import { Link } from "@tanstack/react-router";
import { format } from "date-fns";
import { ArrowUpRight, Clock } from "lucide-react";

export interface RelatedPostSummary {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  published_at: string | null;
  created_at: string;
  reading_minutes: number;
  category_name: string | null;
  author_name: string | null;
}

export function RelatedPosts({ posts }: { posts: RelatedPostSummary[] }) {
  if (!posts.length) return null;

  return (
    <aside aria-label="Related articles" className="mt-12 border-t border-border pt-8">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold tracking-tight">Related articles</h2>
        <Link to="/articles" className="text-xs text-muted-foreground hover:text-foreground">
          Browse all
        </Link>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {posts.map((post) => {
          const date = post.published_at ?? post.created_at;
          return (
            <Link
              key={post.id}
              to="/post/$slug"
              params={{ slug: post.slug }}
              className="group flex flex-col justify-between rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/25"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate font-medium uppercase tracking-wider text-primary">
                    {post.category_name ?? "Article"}
                  </span>
                  <ArrowUpRight
                    className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="mt-2 line-clamp-2 font-display text-sm font-semibold leading-snug group-hover:text-primary">
                  {post.title}
                </h3>
                {post.excerpt && (
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {post.excerpt}
                  </p>
                )}
              </div>
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <time dateTime={date}>{format(new Date(date), "MMM d, yyyy")}</time>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {post.reading_minutes} min
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </aside>
  );
}
