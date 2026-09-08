import { supabase } from "@/integrations/supabase/client";

export type UploadedMedia = { id: string; url: string | null };

/**
 * Uploads a file to Supabase Storage (dm-attachments bucket).
 *
 * Files are encrypted in the browser before upload (preEncrypted)
 * so the server only stores ciphertext.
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

  const filePath = `${uid}/${crypto.randomUUID()}`;

  const { error } = await supabase.storage
    .from("dm-attachments")
    .upload(filePath, blob, {
      contentType: options.mime || blob.type || "application/octet-stream",
      upsert: false,
    });

  if (error) throw new Error(error.message);

  return { id: filePath, url: null };
}

/**
 * Downloads an encrypted attachment from Supabase Storage.
 * Returns the raw encrypted Blob — caller must decrypt it.
 */
export async function downloadMedia(filePath: string): Promise<Blob> {
  const { data, error } = await supabase.storage
    .from("dm-attachments")
    .download(filePath);

  if (error) throw new Error(error.message);
  return data;
}

/**
 * Uploads a public image (post images, covers, avatars) to the app's own
 * storage so the feed keeps loading fast from the CDN. Only direct-message
 * attachments go to the dm-attachments bucket.
 */
export async function uploadPublicImage(file: File | Blob, name: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  const uid = user?.id;
  if (!uid) throw new Error("Sign in to upload files.");

  const ext = (name.split(".").pop() || "webp").toLowerCase().replace(/[^\w]/g, "") || "webp";
  const path = `${uid}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from("post-images").upload(path, file, {
    contentType: (file as File).type || "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error(error.message);

  const { data: signed, error: signErr } = await supabase.storage
    .from("post-images")
    .createSignedUrl(path, 60 * 60 * 24 * 365 * 10);
  if (signErr || !signed?.signedUrl) throw new Error(signErr?.message ?? "Upload failed");
  return signed.signedUrl;
}
