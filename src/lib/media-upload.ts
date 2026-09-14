import { supabase } from "@/integrations/supabase/client";

export type UploadedMedia = { id: string; url: string | null };

const R2_SIGN_URL = "https://jydvotfwvhealwwceiel.supabase.co/functions/v1/r2-sign";

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (session?.access_token) {
    headers["Authorization"] = `Bearer ${session.access_token}`;
  }
  return headers;
}

/**
 * Uploads a file to Cloudflare R2 via the r2-sign edge function (proxied).
 * The file is sent as raw binary in the POST body — r2-sign uploads it
 * server-side, avoiding R2 CORS issues entirely.
 * Used for encrypted DM attachments.
 */
export async function uploadMedia(
  blob: Blob,
  options: {
    name: string;
    mime?: string;
    visibility?: "public" | "private";
    preEncrypted?: boolean;
  },
): Promise<UploadedMedia> {
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id;
  if (!uid) throw new Error("Sign in to upload files.");

  const ext = (options.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  const contentType = options.mime || blob.type || "application/octet-stream";

  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { "Content-Type": contentType };
  if (session?.access_token) {
    headers["Authorization"] = `Bearer ${session.access_token}`;
  }

  const res = await fetch(`${R2_SIGN_URL}?action=upload-proxy&ext=${ext}`, {
    method: "POST",
    headers,
    body: blob,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Upload failed: ${res.status}${errText ? ` — ${errText.slice(0, 100)}` : ""}`);
  }

  const { key } = await res.json();
  return { id: key, url: null };
}

/**
 * Downloads an encrypted attachment. The r2-sign edge function streams the
 * object directly (no separate R2 fetch needed), so there are no R2 CORS
 * issues. Falls back to the legacy Supabase Storage bucket for attachments
 * uploaded before the R2 migration.
 */
export async function downloadMedia(filePath: string): Promise<Blob> {
  // Primary path: R2 via r2-sign proxy (object streamed directly).
  try {
    const headers = await getAuthHeaders();
    const res = await fetch(R2_SIGN_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "download", key: filePath }),
    });
    if (res.ok) return res.blob();
  } catch {
    // r2-sign unreachable — try legacy storage below.
  }

  // Legacy fallback: pre-R2 attachments live in Supabase Storage
  // ("dm-attachments" bucket), keyed by the same path.
  const { data, error } = await supabase.storage.from("dm-attachments").download(filePath);
  if (!error && data) return data;

  throw new Error("Attachment not found");
}

/**
 * Deletes an attachment from both Cloudflare R2 and legacy Supabase Storage.
 * Used when an attachment cannot be decrypted (key mismatch) — the orphaned
 * ciphertext is removed to keep storage clean.
 */
export async function deleteAttachmentStorage(path: string): Promise<void> {
  const storagePath = path.startsWith("storage:") ? path.slice(8) : path;

  // Delete from R2 via r2-sign
  try {
    const headers = await getAuthHeaders();
    await fetch(R2_SIGN_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: "delete", key: storagePath }),
    });
  } catch {
    // may not exist in R2 — ignore
  }

  // Also delete from legacy Supabase Storage if present
  try {
    await supabase.storage.from("dm-attachments").remove([storagePath]);
  } catch {
    // ignore — best-effort cleanup
  }
}

/**
 * Uploads a public image (post images, covers, avatars) to R2.
 * Returns a public CDN URL: https://cdn.pixelabs.in/...
 * The file is proxied through r2-sign to avoid R2 CORS issues.
 */
export async function uploadPublicImage(file: File | Blob, name: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id;
  if (!uid) throw new Error("Sign in to upload files.");

  const ext = (name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "") || "webp";
  const contentType = (file as File).type || "image/webp";

  const { data: { session } } = await supabase.auth.getSession();
  const headers: Record<string, string> = { "Content-Type": contentType };
  if (session?.access_token) {
    headers["Authorization"] = `Bearer ${session.access_token}`;
  }

  const res = await fetch(`${R2_SIGN_URL}?action=upload-proxy&ext=${ext}`, {
    method: "POST",
    headers,
    body: file,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Upload failed: ${res.status}${errText ? ` — ${errText.slice(0, 100)}` : ""}`);
  }

  const { publicUrl } = await res.json();
  return publicUrl;
}
