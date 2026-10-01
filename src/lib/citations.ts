// Citation helpers shared by the article page and the editor preview.
//
// Markers are plain markdown: [1](https://source) — the author adds them with
// the Citation button in the editor, and both the reader view and the editor
// preview turn them into chips + an automatic References list.

export type Citation = { n: number; url: string };

const MARKER = /\[(\d{1,3})\]\((https?:\/\/[^\s)]+)\)/g;
const REFERENCES_HEADING = /^#{1,6}\s*references\b/im;

// Pull [n](url) markers out of the article markdown (deduplicated by URL,
// ordered by their marker number).
export function extractCitations(markdown: string): Citation[] {
  const byUrl = new Map<string, Citation>();
  MARKER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MARKER.exec(markdown)) !== null) {
    const url = m[2];
    if (!byUrl.has(url)) byUrl.set(url, { n: Number(m[1]), url });
  }
  return Array.from(byUrl.values()).sort((a, b) => a.n - b.n);
}

// True when the author already wrote their own References section.
export function hasReferencesHeading(markdown: string): boolean {
  return REFERENCES_HEADING.test(markdown);
}

// A link whose visible text is just a number is a citation marker.
export function citationClassFor(children: unknown): string | undefined {
  const raw = Array.isArray(children) ? children.join("") : children;
  return typeof raw === "string" && /^\d{1,3}$/.test(raw.trim()) ? "citation-ref" : undefined;
}
