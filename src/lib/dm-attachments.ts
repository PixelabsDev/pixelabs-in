import {
  encryptBytesForPeer,
  encryptForPeer,
  decryptBytesFromPeer,
  decryptFromPeer,
} from "@/lib/e2ee";
import { uploadMedia, downloadMedia } from "@/lib/media-upload";
import type { DMAttachment, PublicJwk } from "@/lib/messages-api";

export const MAX_DM_FILE_BYTES = 50 * 1024 * 1024;

export function attachmentKind(mime: string, fileName: string): DMAttachment["kind"] {
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "application/pdf" || fileName.toLowerCase().endsWith(".pdf")) return "pdf";
  return "file";
}

/**
 * Encrypts a file in the browser, uploads the ciphertext to Supabase Storage
 * (dm-attachments bucket) and returns the metadata to attach to a message.
 */
export async function uploadEncryptedAttachment(
  file: File,
  partnerKey: PublicJwk,
  accountId: string,
): Promise<DMAttachment> {
  if (file.size > MAX_DM_FILE_BYTES) throw new Error("File is too large (max 50 MB).");

  const { blob, iv } = await encryptBytesForPeer(
    accountId,
    partnerKey as JsonWebKey,
    await file.arrayBuffer(),
  );

  const { id } = await uploadMedia(blob, {
    name: "attachment",
    mime: "application/octet-stream",
    visibility: "private",
    preEncrypted: true,
  });
  const path = `storage:${id}`;

  const sealedName = await encryptForPeer(accountId, partnerKey as JsonWebKey, file.name);

  return {
    path,
    iv,
    name: `${sealedName.ciphertext}.${sealedName.iv}`,
    kind: attachmentKind(file.type, file.name),
    mime: file.type || "application/octet-stream",
    size: file.size,
  };
}

/**
 * Downloads an encrypted attachment from Supabase Storage and decrypts it.
 * Returns the decrypted Blob ready for display or download.
 */
export async function downloadEncryptedAttachment(
  accountId: string,
  attachment: DMAttachment,
  partnerKey: PublicJwk | null,
): Promise<Blob> {
  const storagePath = attachment.path.startsWith("storage:")
    ? attachment.path.slice(8)
    : attachment.path;

  const encryptedBlob = await downloadMedia(storagePath);
  const decrypted = await decryptBytesFromPeer(
    accountId,
    partnerKey as JsonWebKey | null,
    await encryptedBlob.arrayBuffer(),
    attachment.iv,
  );
  if (!decrypted)
    throw new Error("This attachment cannot be decrypted with the keys available on this device.");
  return new Blob([decrypted], { type: attachment.mime });
}

/**
 * Decrypts the attachment filename (sealed with the peer's public key).
 */
export async function decryptAttachmentName(
  accountId: string,
  sealedName: string,
  partnerKey: PublicJwk | null,
): Promise<string> {
  const [ciphertext, iv] = sealedName.split(".");
  return (
    (await decryptFromPeer(accountId, partnerKey as JsonWebKey | null, ciphertext, iv)) ??
    "attachment"
  );
}
