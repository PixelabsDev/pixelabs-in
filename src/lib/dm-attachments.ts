import { supabase } from "@/integrations/supabase/client";
import { encryptBytesForPeer, encryptForPeer } from "@/lib/e2ee";
import { createDmUpload } from "@/lib/messages.functions";
import type { DMAttachment, PublicJwk } from "@/lib/messages.functions";

export const MAX_DM_FILE_BYTES = 50 * 1024 * 1024;

export function attachmentKind(mime: string, fileName: string): DMAttachment["kind"] {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf" || fileName.toLowerCase().endsWith(".pdf")) return "pdf";
  return "file";
}

/**
 * Encrypts a file in the browser, uploads the ciphertext with a short-lived
 * signed URL and returns the metadata to attach to a message.
 */
export async function uploadEncryptedAttachment(
  file: File,
  partnerKey: PublicJwk,
  recipientId: string,
): Promise<DMAttachment> {
  if (file.size > MAX_DM_FILE_BYTES) throw new Error("File is too large (max 50 MB).");

  const { blob, iv } = await encryptBytesForPeer(partnerKey as JsonWebKey, await file.arrayBuffer());
  const { path, token, bucket } = await createDmUpload({
    data: { recipientId, size: blob.size },
  });

  const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, blob, {
    contentType: "application/octet-stream",
  });
  if (error) throw new Error(error.message);

  const sealedName = await encryptForPeer(partnerKey as JsonWebKey, file.name);

  return {
    path,
    iv,
    name: `${sealedName.ciphertext}.${sealedName.iv}`,
    kind: attachmentKind(file.type, file.name),
    mime: file.type || "application/octet-stream",
    size: file.size,
  };
}
