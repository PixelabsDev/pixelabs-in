// Link-safety checks for article links.
//
// Two different risks, both worth showing the reader before they leave:
//   1. Masking — the visible text names one site while the link goes to another.
//   2. Hidden destinations — shorteners and redirectors where the real target
//      is not visible until you open it, plus look-alike hostnames (punycode,
//      raw IPs, unusually long addresses).

export type LinkWarning = { text: string };

const SHORTENERS = new Set([
  "bit.ly",
  "t.co",
  "tinyurl.com",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "rebrand.ly",
  "cutt.ly",
  "rb.gy",
  "shorturl.at",
  "tiny.cc",
  "lnkd.in",
  "t.ly",
  "shorte.st",
  "adf.ly",
  "s.id",
  "urlz.fr",
  "cli.re",
  "shrtco.de",
]);

const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return "";
  }
}

function bareDomain(host: string): string {
  return host.replace(/^www\./, "");
}

// Domains mentioned in the visible text, e.g. "rbi.org.in" inside a sentence.
// The final label must start with a letter, so version-like tokens inside a URL
// (for example the "2101.04843" in arxiv.org/abs/2101.04843) are not mistaken
// for a domain.
function domainsInText(text: string): string[] {
  const matches = text.match(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z][a-z0-9-]*\b/gi) ?? [];
  return Array.from(new Set(matches.map((m) => m.toLowerCase())));
}

export function linkWarnings(url: string, visibleText = ""): LinkWarning[] {
  const warnings: LinkWarning[] = [];
  const host = hostOf(url);
  if (!host) return warnings;

  const domain = bareDomain(host);

  if (SHORTENERS.has(domain)) {
    warnings.push({
      text: "Shortened link — the real destination stays hidden until you open it.",
    });
  }

  if (host.includes("xn--")) {
    warnings.push({
      text: "This address uses non-Latin characters (xn--) and may imitate a site you know.",
    });
  }

  if (IPV4_RE.test(host) || host.includes(":")) {
    warnings.push({ text: "The link points to a raw IP address, not a named website." });
  }

  if (host.split(".").length > 4) {
    warnings.push({ text: "Unusually long address — worth checking before you open it." });
  }

  // Masking: the text names a domain that is not the one being linked to.
  const named = domainsInText(visibleText);
  const mismatched = named.filter(
    (d) => d !== domain && !domain.endsWith(`.${d}`) && !d.endsWith(`.${domain}`),
  );
  if (mismatched.length) {
    warnings.push({
      text: `The text says ${mismatched[0]}, but this link goes to ${domain}.`,
    });
  }

  return warnings;
}

export function isSuspiciousLink(url: string, visibleText = ""): boolean {
  return linkWarnings(url, visibleText).length > 0;
}
