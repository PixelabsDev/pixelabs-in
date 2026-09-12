// Debug helper: records raw HTTP responses for TanStack server-function RPC
// calls (/_serverFn/*) so that client-side failures like "Invariant failed"
// can be diagnosed from the on-screen error box (screenshot-friendly).

export type ServerFnLogEntry = {
  time: string;
  method: string;
  url: string;
  status: number | null;
  contentType: string | null;
  xTssSerialized: string | null;
  bodyPreview: string;
};

declare global {
  interface Window {
    __serverFnLog?: ServerFnLogEntry[];
    __serverFnLoggerInstalled?: boolean;
  }
}

export function installServerFnLogger() {
  if (typeof window === "undefined") return;
  if (window.__serverFnLoggerInstalled) return;
  window.__serverFnLoggerInstalled = true;
  const log: ServerFnLogEntry[] = (window.__serverFnLog = []);
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (!url.includes("/_serverFn")) {
      return originalFetch(input, init);
    }

    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();

    let response: Response;
    try {
      response = await originalFetch(input, init);
    } catch (err) {
      log.push({
        time: new Date().toISOString(),
        method,
        url,
        status: null,
        contentType: null,
        xTssSerialized: null,
        bodyPreview:
          "FETCH ITSELF FAILED: " +
          (err instanceof Error ? err.message : String(err)),
      });
      if (log.length > 10) log.shift();
      throw err;
    }

    // Read a clone so the app's own reader still works untouched.
    let bodyPreview = "";
    try {
      const clone = response.clone();
      bodyPreview = (await clone.text()).slice(0, 600);
    } catch (err) {
      bodyPreview =
        "<body read error: " +
        (err instanceof Error ? err.message : String(err)) +
        ">";
    }

    log.push({
      time: new Date().toISOString(),
      method,
      url,
      status: response.status,
      contentType: response.headers.get("content-type"),
      xTssSerialized: response.headers.get("x-tss-serialized"),
      bodyPreview,
    });
    if (log.length > 10) log.shift();

    return response;
  };
}

export function getServerFnLog(): ServerFnLogEntry[] {
  if (typeof window === "undefined") return [];
  return window.__serverFnLog ?? [];
}
