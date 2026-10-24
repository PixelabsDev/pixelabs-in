import { describe, it, expect, mock } from "bun:test";
import { uploadEncryptedAttachment, MAX_DM_FILE_BYTES } from "../dm-attachments";
import type { PublicJwk } from "@/lib/messages-api";

mock.module("@/lib/e2ee", () => ({
  encryptBytesForPeer: mock(),
  encryptForPeer: mock(),
  decryptBytesFromPeer: mock(),
  decryptFromPeer: mock(),
}));

mock.module("@/lib/media-upload", () => ({
  uploadMedia: mock(),
  downloadMedia: mock(),
}));

describe("dm-attachments", () => {
  describe("uploadEncryptedAttachment", () => {
    it("throws an error if file size exceeds MAX_DM_FILE_BYTES", async () => {
      // Mock File object with a size larger than MAX_DM_FILE_BYTES
      const largeFile = {
        size: MAX_DM_FILE_BYTES + 1,
        name: "test.txt",
        type: "text/plain",
        arrayBuffer: async () => new ArrayBuffer(0),
      } as unknown as File;

      const partnerKey = { kty: "RSA", e: "AQAB", n: "abc" } as PublicJwk;
      const accountId = "acc_123";

      await expect(uploadEncryptedAttachment(largeFile, partnerKey, accountId)).rejects.toThrow(
        "File is too large (max 50 MB).",
      );
    });
  });
});
