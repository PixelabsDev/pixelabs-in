// Google Safe Browsing — Lookup API v4.
//
// Checks whether a URL appears on Google's lists of malware, phishing and
// unwanted-software sites. Free for non-commercial use; results are cached for
// hours and only looked up when a reader actually opens a link card, so the
// daily quota is never a concern.
//
// The key lives only on the server (SAFE_BROWSING_API_KEY). When it is not
// configured the check is skipped and returns null — the UI then simply shows
// nothing, so the site keeps working with no key at all.

const ENDPOINT = "https://safebrowsing.googleapis.com/v4/threatMatches:find";
const TTL_MS = 6 * 60 * 60 * 1000; // re-check a URL at most every 6 hours
const MAX_ENTRIES = 500; // small in-memory cache; the pod is short-lived

type Cached = { at: number; flagged: boolean };
const cache = new Map<string, Cached>();

export function safeBrowsingConfigured(): boolean {
  return Boolean(process.env.SAFE_BROWSING_API_KEY);
}

function remember(url: string, flagged: boolean) {
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(url, { at: Date.now(), flagged });
}

// true = flagged as unsafe, false = no known threats, null = not checked
// (no API key, or the lookup failed — never treat "unknown" as "safe").
export async function isUrlFlagged(url: string): Promise<boolean | null> {
  const key = process.env.SAFE_BROWSING_API_KEY;
  if (!key) return null;

  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.flagged;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const res = await fetch(`${ENDPOINT}?key=${encodeURIComponent(key)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        client: { clientId: "pixelabs.in", clientVersion: "1.0.0" },
        threatInfo: {
          threatTypes: [
            "MALWARE",
            "SOCIAL_ENGINEERING",
            "UNWANTED_SOFTWARE",
            "POTENTIALLY_HARMFUL_APPLICATION",
          ],
          platformTypes: ["ANY_PLATFORM"],
          threatEntryTypes: ["URL"],
          threatEntries: [{ url }],
        },
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      console.warn("safe-browsing: lookup failed with status", res.status);
      return null;
    }

    const data = (await res.json()) as { matches?: unknown[] };
    const flagged = Array.isArray(data.matches) && data.matches.length > 0;
    remember(url, flagged);
    return flagged;
  } catch (err) {
    console.warn("safe-browsing: lookup error", err);
    return null;
  }
}
