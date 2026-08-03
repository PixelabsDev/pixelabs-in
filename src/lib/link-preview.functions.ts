import { createServerFn } from "@tanstack/react-start";

export interface LinkPreviewData {
  url: string;
  domain: string;
  title: string | null;
  description: string | null;
  image: string | null;
}

function pick(html: string, patterns: RegExp[]): string | null {
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decode(m[1].trim()).slice(0, 300);
  }
  return null;
}

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/** Fetches Open Graph metadata for a public URL so feed cards can show a preview. */
export const fetchLinkPreview = createServerFn({ method: "GET" })
  .inputValidator((data: { url: string }) => {
    const parsed = new URL(data.url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      throw new Error("Unsupported URL");
    }
    return { url: parsed.toString() };
  })
  .handler(async ({ data }): Promise<LinkPreviewData | null> => {
    const domain = new URL(data.url).hostname.replace(/^www\./, "");
    const empty = { url: data.url, domain, title: null, description: null, image: null };
    try {
      const { safeFetch } = await import("@/lib/url-guard.server");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      // safeFetch blocks loopback/link-local/private targets and re-checks redirects (SSRF).
      const res = await safeFetch(data.url, {
        signal: controller.signal,
        headers: { "user-agent": "Mozilla/5.0 (compatible; PixelabsBot/1.0)" },
      });
      clearTimeout(timer);

      if (!res.ok) return { url: data.url, domain, title: null, description: null, image: null };
      const type = res.headers.get("content-type") ?? "";
      if (!type.includes("text/html")) {
        return { url: data.url, domain, title: null, description: null, image: null };
      }
      const html = (await res.text()).slice(0, 200_000);

      const title =
        pick(html, [
          /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
          /<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i,
          /<title[^>]*>([^<]+)<\/title>/i,
        ]) ?? null;
      const description = pick(html, [
        /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
      ]);
      const rawImage = pick(html, [
        /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
        /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
      ]);
      const image = rawImage ? new URL(rawImage, data.url).toString() : null;

      return { url: data.url, domain, title, description, image };
    } catch {
      return { url: data.url, domain, title: null, description: null, image: null };
    }
  });
