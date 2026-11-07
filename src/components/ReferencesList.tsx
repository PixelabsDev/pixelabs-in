import { extractCitations, hasReferencesHeading } from "@/lib/citations";

// Automatic "References" block for an article. Collapsed by default so long
// source URLs stay out of the way until a reader wants them. Skipped when the
// author already wrote their own References section.

/**
 * Citations come from article content, which the author controls, so the URL is
 * untrusted input. Only http(s) may become an anchor: a `javascript:` or `data:`
 * URL in an href is a stored XSS that fires on click. Anything else is rendered
 * as plain text instead of a link.
 */
function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function ReferencesList({ content }: { content: string }) {
  const citations = extractCitations(content);
  if (!citations.length || hasReferencesHeading(content)) return null;
  return (
    <details className="mt-10 rounded-lg border border-border bg-card/50">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold">
        References <span className="font-normal text-muted-foreground">({citations.length})</span>
      </summary>
      <ol className="space-y-2 px-4 pb-4 text-sm">
        {citations.map((c) => {
          const href = safeHref(c.url);
          return (
            <li key={c.url} className="flex gap-2">
              <span className="shrink-0 font-medium text-muted-foreground">[{c.n}]</span>
              {href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="break-all text-primary underline-offset-2 hover:underline"
                >
                  {c.url}
                </a>
              ) : (
                <span className="break-all">{c.url}</span>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}
