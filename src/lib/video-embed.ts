// Video embeds.
//
// Raw <iframe> is blocked by the site's sanitiser on purpose (an iframe can
// host scripts or phishing UI), so an embed written by the editor's YouTube
// button used to disappear on the article page. Instead we rewrite such an
// iframe into a marker link; the renderer turns that into a click-to-play card,
// and only the click creates the real player iframe — from an allowlisted
// provider, with the id we parsed ourselves.

export type VideoRef = { provider: "youtube" | "vimeo"; id: string };

// Marks a link that should render as a video card instead of a plain link.
export const EMBED_MARKER = "#pixelabs-embed";

export function isEmbedMarker(href: string): boolean {
  return href.includes(EMBED_MARKER);
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{6,}$/;

export function parseVideoUrl(input: string): VideoRef | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const host = url.hostname.replace(/^www\./, "").toLowerCase();

  if (host === "youtu.be") {
    const id = url.pathname.slice(1).split("/")[0];
    return YOUTUBE_ID.test(id) ? { provider: "youtube", id } : null;
  }
  if (host === "youtube.com" || host.endsWith(".youtube.com")) {
    if (url.pathname === "/watch") {
      const id = url.searchParams.get("v") ?? "";
      return YOUTUBE_ID.test(id) ? { provider: "youtube", id } : null;
    }
    const match = url.pathname.match(/^\/(?:embed|shorts|v)\/([A-Za-z0-9_-]{6,})/);
    if (match) return { provider: "youtube", id: match[1] };
    return null;
  }
  if (host === "vimeo.com" || host.endsWith(".vimeo.com")) {
    const match = url.pathname.match(/\/(?:video\/)?(\d{6,})/);
    if (match) return { provider: "vimeo", id: match[1] };
  }
  return null;
}

export function videoWatchUrl(ref: VideoRef): string {
  return ref.provider === "youtube"
    ? `https://www.youtube.com/watch?v=${ref.id}`
    : `https://vimeo.com/${ref.id}`;
}

export function videoEmbedSrc(ref: VideoRef): string {
  return ref.provider === "youtube"
    ? `https://www.youtube-nocookie.com/embed/${ref.id}?autoplay=1&rel=0`
    : `https://player.vimeo.com/video/${ref.id}?autoplay=1`;
}

export function videoThumbnail(ref: VideoRef): string | null {
  return ref.provider === "youtube" ? `https://i.ytimg.com/vi/${ref.id}/hqdefault.jpg` : null;
}

// Rewrite <iframe src="…youtube…"></iframe> into a marker link the renderer
// understands. Iframes we cannot recognise are left alone (and stay stripped,
// exactly as before).
export function transformVideoEmbeds(content: string): string {
  return content.replace(
    /<iframe\b[^>]*\bsrc=["']([^"']+)["'][^>]*>\s*<\/iframe>/gi,
    (whole, src: string) => {
      const ref = parseVideoUrl(src);
      if (!ref) return whole;
      // The marker rides in the URL fragment: className values are stripped from
      // anchors by the sanitiser, but the href (fragment included) survives.
      return `<a href="${videoWatchUrl(ref)}${EMBED_MARKER}">Video</a>`;
    },
  );
}
