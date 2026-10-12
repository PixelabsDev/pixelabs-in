import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Search } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { FeedCard } from "@/components/FeedCard";
import { Input } from "@/components/ui/input";
import { fetchCategories, fetchFeed, fetchTrendingCategories } from "@/lib/feed";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/explore")({
  validateSearch: (search: Record<string, unknown>) => ({
    topic: typeof search.topic === "string" ? search.topic : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Explore — Pixelabs.in" },
      {
        name: "description",
        content:
          "Browse trending topics, discover new writers, and search posts and articles on Pixelabs.in.",
      },
      { property: "og:title", content: "Explore — Pixelabs.in" },
      { property: "og:description", content: "Trending topics, new writers, and fresh stories." },
      { property: "og:url", content: "https://www.pixelabs.in/explore" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/explore" }],
  }),
  component: ExplorePage,
});

function ExplorePage() {
  const { topic } = Route.useSearch();
  const [q, setQ] = useState("");

  const categories = useQuery({ queryKey: ["categories"], queryFn: fetchCategories });
  const trending = useQuery({ queryKey: ["trending-topics"], queryFn: fetchTrendingCategories });
  const activeCategory = categories.data?.find((c) => c.slug === topic) ?? null;
  const feed = useQuery({
    queryKey: ["feed", "for-you", activeCategory?.id ?? null],
    queryFn: () => fetchFeed("for-you", activeCategory?.id ?? null),
  });

  const term = q.trim().toLowerCase();
  const items = (feed.data ?? []).filter((item) => {
    if (!term) return true;
    const haystack = item.kind === "note" ? item.body : `${item.title} ${item.excerpt ?? ""}`;
    return haystack.toLowerCase().includes(term);
  });

  return (
    <AppShell>
      <header className="mb-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Explore</h1>
        <div className="relative mt-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search posts and articles"
            className="h-11 rounded-xl pl-9"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            to="/explore"
            search={{ topic: undefined }}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              !topic
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card hover:bg-muted",
            )}
          >
            All topics
          </Link>
          {(categories.data ?? []).map((c) => (
            <Link
              key={c.id}
              to="/explore"
              search={{ topic: c.slug }}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                topic === c.slug
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card hover:bg-muted",
              )}
            >
              {c.name}
            </Link>
          ))}
        </div>
        {(trending.data ?? []).length > 0 && (
          <p className="mt-3 text-xs text-muted-foreground">
            Trending: {(trending.data ?? []).map((t) => `#${t.name}`).join("  ")}
          </p>
        )}
      </header>

      <div className="space-y-3">
        {feed.isPending &&
          [0, 1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        {!feed.isPending && items.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
            Nothing matches that search yet.
          </p>
        )}
        {items.map((item) => (
          <FeedCard key={`${item.kind}-${item.id}`} item={item} />
        ))}
      </div>
    </AppShell>
  );
}
