/**
 * SSRF guard for server-side outbound fetches of user-supplied URLs.
 *
 * Blocks loopback, link-local, cloud-metadata and RFC1918 targets both by
 * literal host and by resolved DNS address, and re-validates every redirect
 * hop so an attacker cannot bounce a public host onto an internal address.
 */

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "instance-data",
]);

const BLOCKED_SUFFIXES = [".local", ".localhost", ".internal", ".home.arpa"];

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false;
  const [a, b] = parts as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local + 169.254.169.254 metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast + reserved
  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, "");
  if (v === "::1" || v === "::" || v === "0:0:0:0:0:0:0:1") return true;
  if (v.startsWith("fc") || v.startsWith("fd")) return true; // unique local
  if (v.startsWith("fe80")) return true; // link-local
  if (v.startsWith("::ffff:")) return isPrivateIPv4(v.slice(7)); // IPv4-mapped
  return false;
}

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

function hostIsBlocked(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return true;
  if (IPV4_RE.test(host)) return isPrivateIPv4(host);
  if (host.includes(":")) return isPrivateIPv6(host);
  return false;
}

/** Resolves a hostname over DNS-over-HTTPS and rejects private results. */
async function resolvesToPublicAddress(hostname: string): Promise<boolean> {
  if (IPV4_RE.test(hostname) || hostname.includes(":")) return !hostIsBlocked(hostname);
  try {
    const answers: string[] = [];
    for (const type of ["A", "AAAA"]) {
      const res = await fetch(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`,
        { headers: { accept: "application/dns-json" } },
      );
      if (!res.ok) continue;
      const json = (await res.json()) as { Answer?: { type: number; data: string }[] };
      for (const a of json.Answer ?? []) {
        if (a.type === 1 || a.type === 28) answers.push(a.data);
      }
    }
    if (!answers.length) return false;
    return answers.every((ip) => (IPV4_RE.test(ip) ? !isPrivateIPv4(ip) : !isPrivateIPv6(ip)));
  } catch {
    return false;
  }
}

export async function assertPublicUrl(url: string): Promise<URL> {
  const parsed = new URL(url);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:")
    throw new Error("Unsupported URL");
  if (parsed.username || parsed.password) throw new Error("Unsupported URL");
  if (parsed.port && !["", "80", "443", "8080"].includes(parsed.port))
    throw new Error("Unsupported URL");
  if (hostIsBlocked(parsed.hostname)) throw new Error("Unsupported URL");
  if (!(await resolvesToPublicAddress(parsed.hostname))) throw new Error("Unsupported URL");
  return parsed;
}

/**
 * fetch() that validates every hop manually (redirect: "manual") so redirects
 * cannot land on an internal address.
 */
export async function safeFetch(url: string, init: RequestInit & { maxRedirects?: number } = {}) {
  const { maxRedirects = 3, ...rest } = init;
  let current = (await assertPublicUrl(url)).toString();

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const res = await fetch(current, { ...rest, redirect: "manual" });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return res;
      current = (await assertPublicUrl(new URL(location, current).toString())).toString();
      continue;
    }
    return res;
  }
  throw new Error("Too many redirects");
}
