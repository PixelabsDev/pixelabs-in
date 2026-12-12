import { useId, useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, ChevronDown, ChevronUp, Clock, Cpu, Tag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AudienceLevel } from "@/lib/clairic-post";
import { cn } from "@/lib/utils";

export interface PostTagChip {
  id?: string;
  name: string;
  slug: string;
}

interface Props {
  takeaways: string[];
  audienceLevel?: AudienceLevel | string | null;
  readingMinutes: number;
  techEntities: string[];
  tags: PostTagChip[];
}

export function PostInsightsCard({
  takeaways,
  audienceLevel,
  readingMinutes,
  techEntities,
  tags,
}: Props) {
  const [open, setOpen] = useState(true);
  const contentId = useId();
  const hasTakeaways = takeaways.length > 0;
  const hasEntities = techEntities.length > 0;
  const hasTags = tags.length > 0;

  if (!hasTakeaways && !hasEntities && !hasTags && !audienceLevel) {
    return null;
  }

  return (
    <section
      aria-label="Article summary and technical metadata"
      className="mt-8 rounded-xl border border-border bg-card/60 p-4 sm:p-5"
    >
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-2",
          open && "border-b border-border/70 pb-3",
        )}
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>Article overview</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {audienceLevel && (
            <Badge variant="secondary" className="font-medium">
              {audienceLevel}
            </Badge>
          )}
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {readingMinutes} min read
          </span>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={contentId}
            onClick={() => setOpen((prev) => !prev)}
            className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <span>{open ? "Hide" : "Show"}</span>
            {open ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {open && (
        <div id={contentId}>
          {hasTakeaways && (
            <div className="mt-3.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Key takeaways
              </h2>
              <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-foreground/90">
                {takeaways.map((point, idx) => (
                  <li key={idx} className="flex gap-2.5">
                    <span
                      aria-hidden="true"
                      className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {hasEntities && (
            <div className="mt-4 border-t border-border/60 pt-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tools &amp; tech mentioned</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {techEntities.map((entity) => (
                  <Badge key={entity} variant="outline" className="font-normal">
                    {entity}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {hasTags && (
            <div className="mt-4 border-t border-border/60 pt-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Topics</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {tags.map((tag) => (
                  <Link
                    key={tag.slug}
                    to="/search"
                    search={{ q: tag.name }}
                    className="inline-flex items-center rounded-full border border-border bg-background px-2.5 py-0.5 text-xs text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
                  >
                    {tag.name}
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
