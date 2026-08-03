import { encryptBytesForPeer, encryptForPeer } from "@/lib/e2ee";
import { uploadMedia } from "@/lib/media-upload";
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
  // Confirms the recipient is allowed to receive files before anything uploads.
  await createDmUpload({ data: { recipientId, size: blob.size } });

  const { id } = await uploadMedia(blob, {
    name: "attachment",
    mime: "application/octet-stream",
    visibility: "private",
    preEncrypted: true,
  });
  const path = `drive:${id}`;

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
