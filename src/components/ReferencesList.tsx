import { extractCitations, hasReferencesHeading } from "@/lib/citations";

// Automatic "References" block for an article. Skipped when the author
// already wrote their own References section.
export function ReferencesList({ content }: { content: string }) {
  const citations = extractCitations(content);
  if (!citations.length || hasReferencesHeading(content)) return null;
  return (
    <section className="mt-10 rounded-lg border border-border bg-card/50 p-4">
      <h2 className="font-display text-base font-semibold">References</h2>
      <ol className="mt-3 space-y-2 text-sm">
        {citations.map((c) => (
          <li key={c.url} className="flex gap-2">
            <span className="shrink-0 font-medium text-muted-foreground">[{c.n}]</span>
            <a
              href={c.url}
              target="_blank"
              rel="noopener noreferrer"
              className="break-all text-primary underline-offset-2 hover:underline"
            >
              {c.url}
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}
