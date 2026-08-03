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

/** Uploads an image that should be viewable by anyone with the link. */
export async function uploadPublicImage(file: File | Blob, name: string): Promise<string> {
  const { url } = await uploadMedia(file, { name, visibility: "public" });
  if (!url) throw new Error("Upload failed");
  return url;
}
