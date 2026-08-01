const URL_RE = /https?:\/\/[^\s<>")]+/i;

/** Returns the first http(s) link found in a body of text. */
export function firstUrl(text: string): string | null {
  const m = text.match(URL_RE);
  if (!m) return null;
  return m[0].replace(/[.,;:!?)]+$/, "");
}
