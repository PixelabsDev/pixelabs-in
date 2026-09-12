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
  token?: {
    present: boolean;
    issuedAt?: string | null;
    expiresAt?: string | null;
    expiredNow?: boolean | null;
    note?: string;
  } | null;
};

declare global {
  interface Window {
    __serverFnLog?: ServerFnLogEntry[];
    __serverFnLoggerInstalled?: boolean;
  }
}

function decodeTokenInfo(authHeader: string | null | undefined) {
  if (!authHeader) return { present: false };
  if (!authHeader.startsWith('Bearer ')) {
    return { present: true, note: 'authorization header present, not Bearer' };
  }
  const token = authHeader.slice(7);
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { present: true, note: 'token present but not a JWT' };
  }
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const payload = JSON.parse(atob(b64));
    const exp = typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    const iat = typeof payload.iat === 'number' ? payload.iat * 1000 : null;
    return {
      present: true,
      issuedAt: iat ? new Date(iat).toISOString() : null,
      expiresAt: exp ? new Date(exp).toISOString() : null,
      expiredNow: exp ? exp <= Date.now() : null,
    };
  } catch {
    return { present: true, note: 'could not decode token payload' };
  }
}

function getAuthHeader(
  input: RequestInfo | URL,
  init?: RequestInit,
): string | null {
  const h = init?.headers;
  if (h instanceof Headers) return h.get('authorization');
  if (h && typeof h === 'object') {
    const anyH = h as Record<string, string>;
    return anyH.Authorization ?? anyH.authorization ?? null;
  }
  if (input instanceof Request) return input.headers.get('authorization');
  return null;
}

export function installServerFnLogger() {
  if (typeof window === 'undefined') return;
  if (window.__serverFnLoggerInstalled) return;
  window.__serverFnLoggerInstalled = true;
  const log: ServerFnLogEntry[] = (window.__serverFnLog = []);
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    if (!url.includes('/_serverFn')) {
      return originalFetch(input, init);
    }

    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    const token = decodeTokenInfo(getAuthHeader(input, init));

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
          'FETCH ITSELF FAILED: ' +
          (err instanceof Error ? err.message : String(err)),
        token,
      });
      if (log.length > 10) log.shift();
      throw err;
    }

    // Read a clone so the app's own reader still works untouched.
    let bodyPreview = '';
    try {
      const clone = response.clone();
      bodyPreview = (await clone.text()).slice(0, 600);
    } catch (err) {
      bodyPreview =
        '<body read error: ' +
        (err instanceof Error ? err.message : String(err)) +
        '>';
    }

    log.push({
      time: new Date().toISOString(),
      method,
      url,
      status: response.status,
      contentType: response.headers.get('content-type'),
      xTssSerialized: response.headers.get('x-tss-serialized'),
      bodyPreview,
      token,
    });
    if (log.length > 10) log.shift();

    return response;
  };
}

export function getServerFnLog(): ServerFnLogEntry[] {
  if (typeof window === 'undefined') return [];
  return window.__serverFnLog ?? [];
}
