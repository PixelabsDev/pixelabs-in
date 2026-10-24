import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { downloadMedia } from "./media-upload";
import { supabase } from "@/integrations/supabase/client";

// Mock Supabase client
vi.mock("@/integrations/supabase/client", () => {
  const downloadMock = vi.fn();
  const fromMock = vi.fn(() => ({
    download: downloadMock,
  }));
  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({
          data: { session: { access_token: "test-token" } },
        }),
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "test-user" } },
        }),
      },
      storage: {
        from: fromMock,
      },
    },
  };
});

describe("downloadMedia", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn();
    vi.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("should successfully download via R2", async () => {
    const mockBlob = new Blob(["r2 data"]);
    const fetchMock = vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: true,
      blob: () => Promise.resolve(mockBlob),
    } as unknown as Response);

    const result = await downloadMedia("test/path.txt");

    expect(result).toBe(mockBlob);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Supabase fallback shouldn't be called
    expect(supabase.storage.from).not.toHaveBeenCalled();
  });

  it("should fallback to legacy storage if R2 fetch throws", async () => {
    // 1. Mock fetch to throw (r2-sign unreachable)
    const fetchMock = vi.mocked(global.fetch).mockRejectedValueOnce(new Error("Network error"));

    // 2. Mock legacy storage to succeed
    const mockBlob = new Blob(["legacy data"]);
    const storageDownloadMock = vi.mocked(supabase.storage.from("dm-attachments").download);
    storageDownloadMock.mockResolvedValueOnce({ data: mockBlob, error: null } as unknown as {
      data: Blob | null;
      error: Error | null;
    });

    // Act
    const result = await downloadMedia("test/path.txt");

    // Assert
    expect(result).toBe(mockBlob);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(supabase.storage.from).toHaveBeenCalledWith("dm-attachments");
    expect(storageDownloadMock).toHaveBeenCalledWith("test/path.txt");
  });

  it("should fallback to legacy storage if R2 fetch returns not ok", async () => {
    // 1. Mock fetch to return !res.ok
    const fetchMock = vi.mocked(global.fetch).mockResolvedValueOnce({
      ok: false,
    } as unknown as Response);

    // 2. Mock legacy storage to succeed
    const mockBlob = new Blob(["legacy data"]);
    const storageDownloadMock = vi.mocked(supabase.storage.from("dm-attachments").download);
    storageDownloadMock.mockResolvedValueOnce({ data: mockBlob, error: null } as unknown as {
      data: Blob | null;
      error: Error | null;
    });

    // Act
    const result = await downloadMedia("test/path.txt");

    // Assert
    expect(result).toBe(mockBlob);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(supabase.storage.from).toHaveBeenCalledWith("dm-attachments");
    expect(storageDownloadMock).toHaveBeenCalledWith("test/path.txt");
  });

  it("should throw error if both R2 and legacy storage fail", async () => {
    // 1. Mock fetch to throw
    const fetchMock = vi.mocked(global.fetch).mockRejectedValueOnce(new Error("Network error"));

    // 2. Mock legacy storage to return error
    const storageDownloadMock = vi.mocked(supabase.storage.from("dm-attachments").download);
    storageDownloadMock.mockResolvedValueOnce({
      data: null,
      error: new Error("Not found"),
    } as unknown as { data: Blob | null; error: Error | null });

    // Act & Assert
    await expect(downloadMedia("test/path.txt")).rejects.toThrow("Attachment not found");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(supabase.storage.from).toHaveBeenCalledWith("dm-attachments");
    expect(storageDownloadMock).toHaveBeenCalledWith("test/path.txt");
  });
});
