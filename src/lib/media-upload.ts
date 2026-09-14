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

// Convert a Blob/File to a base64 string (chunked to avoid stack overflow).
async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Proxies a file upload through the r2-sign edge function.
 * The file is base64-encoded inside a JSON body — this avoids all
 * CORS issues (browser never talks to R2 directly).
 */
async function proxyUpload(
  blob: Blob,
  ext: string,
  contentType: string,
): Promise<{ key: string; publicUrl: string }> {
  const headers = await getAuthHeaders();
  const base64Data = await blobToBase64(blob);

  const res = await fetch(R2_SIGN_URL, {
    method: "POST",
    headers,
    body: JSON.stringify({
      action: "upload-proxy",
      ext,
      contentType,
      data: base64Data,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Upload failed: ${res.status}${errText ? ` — ${errText.slice(0, 100)}` : ""}`);
  }

  return res.json();
}

/**
 * Uploads a file to Cloudflare R2 via the r2-sign edge function (proxied).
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

  const { key } = await proxyUpload(blob, ext, contentType);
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
 * The file is proxied through r2-sign (base64 in JSON) to avoid R2 CORS.
 */
export async function uploadPublicImage(file: File | Blob, name: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id;
  if (!uid) throw new Error("Sign in to upload files.");

  const ext = (name.split(".").pop() || "webp").toLowerCase().replace(/[^a-z0-9]/g, "") || "webp";
  const contentType = (file as File).type || "image/webp";

  const { publicUrl } = await proxyUpload(file, ext, contentType);
  return publicUrl;
}
