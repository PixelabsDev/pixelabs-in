import { describe, it, expect, vi, beforeEach } from "vitest";

// We need to use vi.resetModules() to reset the module state (icePromise)
// between tests. To do this effectively, we should import dynamically or
// write the test in a way that checks the behavior.

const getIceServersMock = vi.fn();

vi.mock("@/lib/ice.functions", () => ({
  getIceServers: () => getIceServersMock(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn(),
    channel: vi.fn(),
  },
}));

describe("loadIceServers", () => {
  beforeEach(() => {
    vi.resetModules();
    getIceServersMock.mockReset();
  });

  it("should return ICE_SERVERS fallback and clear cache on empty array", async () => {
    getIceServersMock.mockResolvedValue([]);
    const { loadIceServers, ICE_SERVERS } = await import("../call-signal");

    // First call with empty array should throw internally and catch, returning ICE_SERVERS
    const servers1 = await loadIceServers();
    expect(servers1).toEqual(ICE_SERVERS);
    expect(getIceServersMock).toHaveBeenCalledTimes(1);

    // Because the cache was cleared on error, a second call should fetch again
    getIceServersMock.mockResolvedValue([{ urls: "turn:fake" }]);
    const servers2 = await loadIceServers();

    expect(servers2).toEqual([{ urls: "turn:fake" }]);
    expect(getIceServersMock).toHaveBeenCalledTimes(2);
  });

  it("should return ICE_SERVERS fallback and clear cache on error", async () => {
    getIceServersMock.mockRejectedValue(new Error("Network error"));
    const { loadIceServers, ICE_SERVERS } = await import("../call-signal");

    // First call with error should catch, returning ICE_SERVERS
    const servers1 = await loadIceServers();
    expect(servers1).toEqual(ICE_SERVERS);
    expect(getIceServersMock).toHaveBeenCalledTimes(1);

    // Because the cache was cleared on error, a second call should fetch again
    getIceServersMock.mockResolvedValue([{ urls: "turn:fake2" }]);
    const servers2 = await loadIceServers();

    expect(servers2).toEqual([{ urls: "turn:fake2" }]);
    expect(getIceServersMock).toHaveBeenCalledTimes(2);
  });

  it("should cache successful responses", async () => {
    const mockServers = [{ urls: "stun:fake" }];
    getIceServersMock.mockResolvedValue(mockServers);
    const { loadIceServers } = await import("../call-signal");

    const servers1 = await loadIceServers();
    expect(servers1).toEqual(mockServers);
    expect(getIceServersMock).toHaveBeenCalledTimes(1);

    // Second call should return cached promise without calling getIceServers again
    const servers2 = await loadIceServers();
    expect(servers2).toEqual(mockServers);
    expect(getIceServersMock).toHaveBeenCalledTimes(1);
  });
});
