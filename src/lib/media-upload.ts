import { supabase } from "@/integrations/supabase/client";

export type UploadedMedia = { id: string; url: string | null };

/**
 * Uploads a file to the site's Google Drive storage through the server.
 *
 * The server encrypts the bytes before they reach Drive unless the caller
 * already encrypted them in the browser (`preEncrypted`).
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
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Sign in to upload files.");

  const res = await fetch("/api/media/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/octet-stream",
      "x-file-name": options.name.replace(/[^\w.\- ]/g, "_"),
      "x-file-type": options.mime || blob.type || "application/octet-stream",
      "x-visibility": options.visibility ?? "private",
      ...(options.preEncrypted ? { "x-precrypted": "1" } : {}),
    },
    body: blob,
  });

  if (!res.ok) throw new Error((await res.text()) || "Upload failed");
  return (await res.json()) as UploadedMedia;
}

/**
 * Uploads a public image (post images, covers, avatars) to the app's own
 * storage so the feed keeps loading fast from the CDN. Only direct-message
 * attachments go to Google Drive.
 */
export async function uploadPublicImage(file: File | Blob, name: string): Promise<string> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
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

