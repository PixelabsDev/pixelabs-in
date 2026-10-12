/**
 * Moves existing direct-message attachments from Cloud storage to Google Drive.
 *
 * Only DM attachments live on Drive — post images, covers and avatars stay in
 * the app's own storage so the feed keeps loading fast.
 */

import { DriveQuotaExceededError } from "@/lib/drive.server";

const DM_BUCKET = "dm-attachments";

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Moves one stored object to Drive (or reuses it if already moved). */
async function moveObject(
  bucket: string,
  path: string,
  opts: { mime: string; ownerId?: string | null },
): Promise<string> {
  const db = await admin();
  const { data: existing } = await db
    .from("drive_files")
    .select("id")
    .eq("source_bucket", bucket)
    .eq("source_path", path)
    .maybeSingle();
  if (existing?.id) return existing.id;

  const { data: blob, error } = await db.storage.from(bucket).download(path);
  if (error || !blob) throw new Error(`download failed: ${bucket}/${path}`);

  // DM files are already encrypted in the sender's browser, so they are
  // uploaded to Drive exactly as they are.
  const bytes = new Uint8Array(await blob.arrayBuffer());

  const { driveUpload } = await import("@/lib/drive.server");
  const driveFileId = await driveUpload(
    bytes,
    `${path.replace(/[^\w.-]/g, "_")}.bin`,
    "application/octet-stream",
  );

  const { data: row, error: insErr } = await db
    .from("drive_files")
    .insert({
      drive_file_id: driveFileId,
      owner_id: opts.ownerId ?? null,
      mime: opts.mime,
      size_bytes: bytes.byteLength,
      server_encrypted: false,
      visibility: "private",
      source_bucket: bucket,
      source_path: path,
    })
    .select("id")
    .single();
  if (insErr || !row) throw new Error(insErr?.message ?? "could not register file");

  try {
    await db.storage.from(bucket).remove([path]);
  } catch {
    // leaving the original behind is harmless; the reference already points to Drive
  }
  return row.id;
}

export type MigrationProgress = {
  moved: number;
  remaining: number;
  done: boolean;
  errors: string[];
};

/** Counts DM attachments still living in Cloud storage. */
export async function migrationRemaining(): Promise<number> {
  const db = await admin();
  const { count } = await db
    .from("direct_messages")
    .select("id", { count: "exact", head: true })
    .not("attachment_path", "is", null)
    .not("attachment_path", "like", "drive:%");
  return count ?? 0;
}

/** Migrates a small batch of attachments and returns the progress afterwards. */
export async function migrateBatch(limit = 5): Promise<MigrationProgress> {
  const db = await admin();
  const errors: string[] = [];
  let moved = 0;

  const { data: dms } = await db
    .from("direct_messages")
    .select("id, sender_id, attachment_path, attachment_mime")
    .not("attachment_path", "is", null)
    .not("attachment_path", "like", "drive:%")
    .limit(limit);

  for (const dm of dms ?? []) {
    try {
      const id = await moveObject(DM_BUCKET, dm.attachment_path as string, {
        mime: dm.attachment_mime ?? "application/octet-stream",
        ownerId: dm.sender_id,
      });
      await db
        .from("direct_messages")
        .update({ attachment_path: `drive:${id}` })
        .eq("id", dm.id);
      moved += 1;
    } catch (err) {
      if (err instanceof DriveQuotaExceededError) {
        errors.push(`message ${dm.id}: daily Drive upload quota reached (750 GB/24h)`);
        return { moved, remaining: await migrationRemaining(), done: true, errors };
      }
      errors.push(`message ${dm.id}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  const remaining = await migrationRemaining();
  return { moved, remaining, done: remaining === 0 || moved === 0, errors };
}
