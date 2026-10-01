import { extractCitations, hasReferencesHeading } from "@/lib/citations";

// Automatic "References" block for an article. Collapsed by default so long
// source URLs stay out of the way until a reader wants them. Skipped when the
// author already wrote their own References section.
export function ReferencesList({ content }: { content: string }) {
  const citations = extractCitations(content);
  if (!citations.length || hasReferencesHeading(content)) return null;
  return (
    <details className="mt-10 rounded-lg border border-border bg-card/50">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold">
        References{" "}
        <span className="font-normal text-muted-foreground">({citations.length})</span>
      </summary>
      <ol className="space-y-2 px-4 pb-4 text-sm">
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
    </details>
  );
}
