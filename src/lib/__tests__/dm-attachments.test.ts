import { describe, it, expect, vi } from "vitest";
import { uploadEncryptedAttachment, MAX_DM_FILE_BYTES } from "../dm-attachments";
import type { PublicJwk } from "@/lib/messages-api";

vi.mock("@/lib/e2ee", () => ({
  encryptBytesForPeer: vi.fn(),
  encryptForPeer: vi.fn(),
  decryptBytesFromPeer: vi.fn(),
  decryptFromPeer: vi.fn(),
}));

vi.mock("@/lib/media-upload", () => ({
  uploadMedia: vi.fn(),
  downloadMedia: vi.fn(),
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
