// Citation helpers shared by the article page and the editor preview.
//
// Markers are plain markdown: [1](https://source) — the author adds them with
// the Citation button in the editor, and both the reader view and the editor
// preview turn them into chips + an automatic References list.

export type Citation = { n: number; url: string };

// Markdown marker: [1](https://source)
const MD_MARKER = /\[(\d{1,3})\]\((https?:\/\/[^\s)]+)\)/g;
// HTML marker: <a href="https://source">1</a> (used by the HTML editor)
const HTML_MARKER = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>\s*(\d{1,3})\s*<\/a>/gi;
const REFERENCES_HEADING = /^#{1,6}\s*references\b/im;
const REFERENCES_HTML_HEADING = /<h[1-6]\b[^>]*>\s*references\s*<\/h[1-6]>/i;
// <details><summary>References (7)</summary>…</details>
const REFERENCES_SUMMARY = /<summary\b[^>]*>\s*references\b/i;

// Pull citation markers out of the article source (markdown or HTML),
// deduplicated by URL and ordered by their marker number.
export function extractCitations(source: string): Citation[] {
  const byUrl = new Map<string, Citation>();

  MD_MARKER.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MD_MARKER.exec(source)) !== null) {
    const url = m[2];
    if (!byUrl.has(url)) byUrl.set(url, { n: Number(m[1]), url });
  }

  HTML_MARKER.lastIndex = 0;
  while ((m = HTML_MARKER.exec(source)) !== null) {
    const url = m[1];
    if (!byUrl.has(url)) byUrl.set(url, { n: Number(m[2]), url });
  }

  return Array.from(byUrl.values()).sort((a, b) => a.n - b.n);
}

// True when the author already wrote their own References section
// (markdown heading or HTML heading).
export function hasReferencesHeading(source: string): boolean {
  return (
    REFERENCES_HEADING.test(source) ||
    REFERENCES_HTML_HEADING.test(source) ||
    REFERENCES_SUMMARY.test(source)
  );
}

// A link whose visible text is just a number is a citation marker.
export function citationClassFor(children: unknown): string | undefined {
  const raw = Array.isArray(children) ? children.join("") : children;
  return typeof raw === "string" && /^\d{1,3}$/.test(raw.trim()) ? "citation-ref" : undefined;
}

// ---------------------------------------------------------------------------
// Author-written References sections are collapsed automatically, so a reader
// sees a "References" toggle instead of a wall of URLs — no manual <details>
// needed in the post.
// ---------------------------------------------------------------------------

const HTML_REFERENCES_HEADING = /<h([1-6])\b[^>]*>\s*([^<]*?references[^<]*?)\s*<\/h\1\s*>/i;
const NEXT_HTML_HEADING = /<h[1-6]\b[^>]*>/i;
const MD_REFERENCES_HEADING = /^[ \t]*#{1,6}[ \t]*references[^\n]*$/im;
const NEXT_MD_HEADING = /^[ \t]*#{1,6}[ \t]+\S.*$/m;

export function collapseReferencesSection(source: string): string {
  // Already a toggle (author wrote <details> or we wrapped it before): leave it.
  if (/<summary\b[^>]*>\s*references\b/i.test(source)) return source;

  const html = HTML_REFERENCES_HEADING.exec(source);
  if (html) {
    const label = html[2].trim() || "References";
    const before = source.slice(0, html.index);
    const after = source.slice(html.index + html[0].length);
    const next = NEXT_HTML_HEADING.exec(after);
    const body = (next ? after.slice(0, next.index) : after).trim();
    const tail = next ? after.slice(next.index) : "";
    return `${before}<details>\n  <summary>${label}</summary>\n  ${body}\n</details>\n${tail}`;
  }

  const md = MD_REFERENCES_HEADING.exec(source);
  if (md) {
    const label = md[0].replace(/^[ \t]*#{1,6}[ \t]*/, "").trim() || "References";
    const before = source.slice(0, md.index);
    const rest = source.slice(md.index + md[0].length).replace(/^\n+/, "");
    const next = NEXT_MD_HEADING.exec(rest);
    const body = (next ? rest.slice(0, next.index) : rest).trim();
    const tail = next ? rest.slice(next.index) : "";
    return `${before}<details>\n  <summary>${label}</summary>\n\n${body}\n\n</details>\n\n${tail}`;
  }

  return source;
}
