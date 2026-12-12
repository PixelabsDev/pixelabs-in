import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { FeedCard } from "@/components/FeedCard";
import { FeedCardSkeleton } from "@/components/FeedCardSkeleton";
import { fetchCategories, fetchFeed } from "@/lib/feed";

export const Route = createFileRoute("/articles")({
  head: () => ({
    meta: [
      { title: "Articles — Pixelabs.in" },
      {
        name: "description",
        content: "Long-form stories, essays, and guides published by the Pixelabs.in community.",
      },
      { property: "og:title", content: "Articles — Pixelabs.in" },
      {
        property: "og:description",
        content: "Long-form stories, essays, and guides from everyday creators.",
      },
      { property: "og:url", content: "https://web.pixelabs.in/articles" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://web.pixelabs.in/articles" }],
  }),
  component: ArticlesPage,
});

function ArticlesPage() {
  useQuery({ queryKey: ["categories"], queryFn: fetchCategories });
  const feed = useQuery({
    queryKey: ["feed", "articles", null],
    queryFn: () => fetchFeed("articles", null),
  });

  return (
    <div className="px-4 py-4 sm:px-6">
      <header className="mb-4">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Articles</h1>
        <p className="mt-1 text-sm text-muted-foreground">Long-form reads from the community.</p>
      </header>
      <div className="space-y-3">
        {feed.isPending && <FeedCardSkeleton count={3} showCover />}
        {!feed.isPending && feed.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
            No articles published yet.
          </p>
        )}
        {feed.data?.map((item, i) => (
          <FeedCard key={item.id} item={item} priority={i === 0} />
        ))}
      </div>
    </div>
  );
}
