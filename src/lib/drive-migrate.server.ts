/**
 * One-time migration of existing media from Cloud storage to Google Drive.
 *
 * Runs in small batches so it can be driven from the admin dashboard without
 * timing out. Every reference in the database is rewritten as its file moves,
 * so old links keep working the moment the batch finishes.
 */

const PUBLIC_BUCKET = "post-images";
const DM_BUCKET = "dm-attachments";
const STORAGE_URL_RE = /https?:\/\/[^\s"')]+\/object\/sign\/post-images\/([^?"'\s)]+)(\?[^\s"')]*)?/g;

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function guessMime(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    gif: "image/gif",
    avif: "image/avif",
    svg: "image/svg+xml",
  };
  return map[ext] ?? "image/jpeg";
}

/** Moves one stored object to Drive (or reuses it if already moved). */
async function moveObject(
  bucket: string,
  path: string,
  opts: { visibility: "public" | "private"; preEncrypted: boolean; mime: string; ownerId?: string | null },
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

  const raw = new Uint8Array(await blob.arrayBuffer());
  const { encryptMedia } = await import("@/lib/media-crypto.server");
  const bytes = opts.preEncrypted ? raw : await encryptMedia(raw);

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
      size_bytes: raw.byteLength,
      server_encrypted: !opts.preEncrypted,
      visibility: opts.visibility,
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

/** Rewrites every legacy storage URL inside a block of text. */
async function rewriteText(text: string, ownerId?: string | null): Promise<string> {
  const matches = [...text.matchAll(STORAGE_URL_RE)];
  let out = text;
  for (const match of matches) {
    const path = decodeURIComponent(match[1]);
    const id = await moveObject(PUBLIC_BUCKET, path, {
      visibility: "public",
      preEncrypted: false,
      mime: guessMime(path),
      ownerId,
    });
    out = out.split(match[0]).join(`/api/public/media/${id}`);
  }
  return out;
}

export type MigrationProgress = {
  moved: number;
  remaining: number;
  done: boolean;
  errors: string[];
};

/** Notes whose images still point at Cloud storage. */
async function legacyNotes(limit: number) {
  const db = await admin();
  const { data } = await db
    .from("notes")
    .select("id, author_id, image_urls")
    .not("image_urls", "is", null)
    .order("created_at", { ascending: true })
    .limit(500);
  return (data ?? [])
    .filter((n) => ((n.image_urls ?? []) as string[]).some((u) => u.includes("/post-images/")))
    .slice(0, limit);
}

async function countLegacyNotes(): Promise<number> {
  return (await legacyNotes(10_000)).length;
}

/** Counts everything still living in Cloud storage. */
export async function migrationRemaining(): Promise<number> {
  const db = await admin();
  const [notes, posts, covers, profiles, dms] = await Promise.all([
    countLegacyNotes(),
    db.from("posts").select("id", { count: "exact", head: true }).ilike("content", "%/post-images/%"),
    db.from("posts").select("id", { count: "exact", head: true }).ilike("cover_image_url", "%/post-images/%"),
    db.from("profiles").select("id", { count: "exact", head: true }).ilike("avatar_url", "%/post-images/%"),
    db
      .from("direct_messages")
      .select("id", { count: "exact", head: true })
      .not("attachment_path", "is", null)
      .not("attachment_path", "like", "drive:%"),
  ]);
  return (
    notes + (posts.count ?? 0) + (covers.count ?? 0) + (profiles.count ?? 0) + (dms.count ?? 0)
  );
}

/** Migrates a small batch of records and returns the progress afterwards. */
export async function migrateBatch(limit = 5): Promise<MigrationProgress> {
  const db = await admin();
  const errors: string[] = [];
  let moved = 0;

  const notes = await legacyNotes(limit);
  for (const note of notes) {
    try {
      const urls = await Promise.all(
        ((note.image_urls ?? []) as string[]).map((url) => rewriteText(url, note.author_id)),
      );
      await db.from("notes").update({ image_urls: urls }).eq("id", note.id);
      moved += 1;
    } catch (err) {
      errors.push(`note ${note.id}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  const { data: posts } = await db
    .from("posts")
    .select("id, author_id, content, cover_image_url")
    .or("content.ilike.%/post-images/%,cover_image_url.ilike.%/post-images/%")
    .limit(limit);
  for (const post of posts ?? []) {
    try {
      const content = await rewriteText(post.content ?? "", post.author_id);
      const cover = post.cover_image_url
        ? await rewriteText(post.cover_image_url, post.author_id)
        : post.cover_image_url;
      await db.from("posts").update({ content, cover_image_url: cover }).eq("id", post.id);
      moved += 1;
    } catch (err) {
      errors.push(`post ${post.id}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  const { data: profiles } = await db
    .from("profiles")
    .select("id, avatar_url")
    .ilike("avatar_url", "%/post-images/%")
    .limit(limit);
  for (const profile of profiles ?? []) {
    try {
      const avatar = await rewriteText(profile.avatar_url ?? "", profile.id);
      await db.from("profiles").update({ avatar_url: avatar }).eq("id", profile.id);
      moved += 1;
    } catch (err) {
      errors.push(`profile ${profile.id}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  const { data: dms } = await db
    .from("direct_messages")
    .select("id, sender_id, attachment_path, attachment_mime")
    .not("attachment_path", "is", null)
    .not("attachment_path", "like", "drive:%")
    .limit(limit);
  for (const dm of dms ?? []) {
    try {
      const id = await moveObject(DM_BUCKET, dm.attachment_path as string, {
        visibility: "private",
        preEncrypted: true,
        mime: dm.attachment_mime ?? "application/octet-stream",
        ownerId: dm.sender_id,
      });
      await db.from("direct_messages").update({ attachment_path: `drive:${id}` }).eq("id", dm.id);
      moved += 1;
    } catch (err) {
      errors.push(`message ${dm.id}: ${err instanceof Error ? err.message : "failed"}`);
    }
  }

  const remaining = await migrationRemaining();
  return { moved, remaining, done: remaining === 0 || moved === 0, errors };
}
