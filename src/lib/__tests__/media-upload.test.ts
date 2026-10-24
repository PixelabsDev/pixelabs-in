import { describe, it, expect, vi, beforeEach } from "vitest";
import { deleteAttachmentStorage } from "../media-upload";
import { supabase } from "@/integrations/supabase/client";

// Mock Supabase
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "test-token" } } }),
    },
    storage: {
      from: vi.fn(() => ({
        remove: vi.fn().mockResolvedValue({ data: null, error: null }),
      })),
    },
  },
}));

describe("deleteAttachmentStorage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    global.fetch = vi.fn().mockResolvedValue({ ok: true });
  });

  it("should successfully delete from both R2 and Supabase", async () => {
    await deleteAttachmentStorage("storage:test/path.jpg");

    // Check R2 fetch was called
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ action: "delete", key: "test/path.jpg" }),
      }),
    );

    // Check Supabase storage was called
    expect(supabase.storage.from).toHaveBeenCalledWith("dm-attachments");
  });

  it("should handle R2 fetch failure and continue to Supabase cleanup", async () => {
    // Mock fetch to fail
    global.fetch = vi.fn().mockRejectedValue(new Error("Network Error"));

    await deleteAttachmentStorage("storage:test/path.jpg");

    // Supabase should still have been called despite R2 failure
    expect(supabase.storage.from).toHaveBeenCalledWith("dm-attachments");
  });

  it("should handle Supabase failure gracefully", async () => {
    // Mock Supabase to fail
    const mockRemove = vi.fn().mockRejectedValue(new Error("Supabase Error"));
    vi.mocked(supabase.storage.from).mockReturnValue({
      remove: mockRemove,
    } as unknown as ReturnType<typeof supabase.storage.from>);

    // Should not throw
    await deleteAttachmentStorage("test/path.jpg");

    // Supabase remove should have been called and handled
    expect(mockRemove).toHaveBeenCalledWith(["test/path.jpg"]);
  });
});
