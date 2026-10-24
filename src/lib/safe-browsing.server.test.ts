import { describe, expect, test, mock, beforeEach, afterEach, spyOn } from "bun:test";
import { isUrlFlagged } from "./safe-browsing.server";

describe("isUrlFlagged error paths and timeouts", () => {
  let originalFetch: typeof global.fetch;
  let originalEnv: string | undefined;

  beforeEach(() => {
    originalFetch = global.fetch;
    originalEnv = process.env.SAFE_BROWSING_API_KEY;
    process.env.SAFE_BROWSING_API_KEY = "test-key";
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env.SAFE_BROWSING_API_KEY = originalEnv;
  });

  test("returns null and logs warning on fetch error", async () => {
    const consoleWarnSpy = spyOn(console, "warn").mockImplementation(() => {});

    global.fetch = mock().mockRejectedValue(new Error("Network Error"));

    const result = await isUrlFlagged("https://example.com/error");

    expect(result).toBeNull();
    expect(consoleWarnSpy).toHaveBeenCalledWith("safe-browsing: lookup error", expect.any(Error));

    consoleWarnSpy.mockRestore();
  });

  test("returns null and logs warning on fetch timeout", async () => {
    const consoleWarnSpy = spyOn(console, "warn").mockImplementation(() => {});

    const originalSetTimeout = global.setTimeout;
    // mock setTimeout to immediately call the callback (the abort controller)
    global.setTimeout = ((cb: () => void) => {
      cb();
      return 1 as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;

    global.fetch = mock().mockImplementation(
      async (_url: string | URL | globalThis.Request, init?: RequestInit) => {
        if (init?.signal?.aborted) {
          throw new Error("AbortError");
        }
        return new Promise((_, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new Error("AbortError"));
          });
        });
      },
    );

    const result = await isUrlFlagged("https://example.com/timeout");

    expect(result).toBeNull();
    expect(consoleWarnSpy).toHaveBeenCalledWith("safe-browsing: lookup error", expect.any(Error));

    global.setTimeout = originalSetTimeout;
    consoleWarnSpy.mockRestore();
  });
});
