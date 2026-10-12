// M8: cookie-backed session storage for the Supabase client.
//
// The auth session (access + refresh tokens) used to live in localStorage,
// where any script on the page could read it directly. It now lives in
// chunked cookies with Secure + SameSite=Lax (plus the __Host- prefix on
// HTTPS, which pins the cookie to this exact host so a sibling subdomain
// cannot inject session cookies). The first read migrates an existing
// localStorage session into cookies and deletes the legacy key.
//
// NOT httpOnly: the client SDK must still read the session itself because
// the app talks to Supabase directly from the browser (E2EE DMs decrypt in
// the client, uploads are signed client-side). A fully server-proxied
// session would be a larger architectural change.

const CHUNK_SIZE = 3184; // keeps name + value + attributes under the 4KB cookie budget
const MAX_CHUNKS = 20;

function isHttps(): boolean {
  return typeof location !== "undefined" && location.protocol === "https:";
}

function cookieName(key: string, chunkIndex?: number): string {
  const prefix = isHttps() ? "__Host-" : "";
  return chunkIndex === undefined ? `${prefix}${key}` : `${prefix}${key}.${chunkIndex}`;
}

function parseCookies(): Map<string, string> {
  const map = new Map<string, string>();
  if (typeof document === "undefined") return map;
  const raw = document.cookie;
  if (!raw) return map;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name) map.set(name, part.slice(idx + 1).trim());
  }
  return map;
}

function setCookie(name: string, value: string): void {
  const attrs = ["Path=/", "SameSite=Lax", `Max-Age=${60 * 60 * 24 * 365}`];
  if (isHttps()) attrs.push("Secure");
  document.cookie = `${name}=${value}; ${attrs.join("; ")}`;
}

function expireCookie(name: string): void {
  // A __Host- cookie write is rejected by the browser unless it carries
  // Secure, Path=/ and no Domain — and deletion is a write. Without the
  // Secure attribute every sweep/expiry silently no-oped, so stale
  // session chunks survived sign-out forever and later corrupted
  // reassembly ("signed out but auth cookies present").
  const attrs = ["Path=/", "SameSite=Lax", "Max-Age=0"];
  if (isHttps()) attrs.push("Secure");
  document.cookie = `${name}=; ${attrs.join("; ")}`;
}

function readValue(cookies: Map<string, string>, key: string): string | null {
  const base = cookieName(key);
  const chunks: Array<[number, string]> = [];
  let single: string | null = null;
  for (const [name, value] of cookies) {
    if (name === base) {
      single = value;
    } else if (name.startsWith(`${base}.`)) {
      const suffix = name.slice(base.length + 1);
      if (/^\d+$/.test(suffix)) chunks.push([Number(suffix), value]);
    }
  }
  const encoded = chunks.length
    ? chunks
        .sort((a, b) => a[0] - b[0])
        .map((c) => c[1])
        .join("")
    : single;
  if (encoded === null) return null;
  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

function sweepCookies(key: string): void {
  for (let i = 0; i < MAX_CHUNKS; i++) expireCookie(cookieName(key, i));
  expireCookie(cookieName(key));
}

function writeValue(key: string, value: string): boolean {
  // Sweep first: the new value may need fewer chunks than the old one.
  sweepCookies(key);
  const encoded = encodeURIComponent(value);
  const chunks = Math.ceil(encoded.length / CHUNK_SIZE);
  if (chunks <= 1) {
    setCookie(cookieName(key), encoded);
    return true;
  }
  if (chunks > MAX_CHUNKS) {
    console.error("[cookieAuthStorage] session too large for cookies; not persisting");
    return false;
  }
  for (let i = 0; i < chunks; i++) {
    setCookie(cookieName(key, i), encoded.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
  }
  return true;
}

export function cookieAuthStorage() {
  return {
    getItem: async (key: string): Promise<string | null> => {
      let value = readValue(parseCookies(), key);
      if (value === null) {
        // One-time migration of a legacy localStorage session.
        try {
          const legacy = localStorage.getItem(key);
          if (legacy !== null) {
            writeValue(key, legacy);
            localStorage.removeItem(key);
            value = legacy;
          }
        } catch {
          /* localStorage unavailable — nothing to migrate */
        }
      }
      return value;
    },
    setItem: async (key: string, value: string): Promise<void> => {
      if (value === "") {
        sweepCookies(key);
        return;
      }
      if (!writeValue(key, value)) return;
      // Cookie writes can fail silently (blocked cookies, quota, or another
      // tab rewriting the same chunked cookies mid-write). Verify what
      // actually landed and rewrite once — otherwise this tab looks signed
      // in while every future page load finds no (or torn) session.
      if (readValue(parseCookies(), key) !== value) {
        writeValue(key, value);
        if (readValue(parseCookies(), key) !== value) {
          console.warn("[cookieAuthStorage] session cookie verification failed after retry");
        }
      }
    },
    removeItem: async (key: string): Promise<void> => {
      sweepCookies(key);
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    },
  };
}
