import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Composer } from "@/components/Composer";
import { FeedCard } from "@/components/FeedCard";
import { fetchCategories, fetchFeed, type FeedItem, type FeedTab } from "@/lib/feed";
import { cn } from "@/lib/utils";

const TABS: { value: FeedTab; label: string }[] = [
  { value: "for-you", label: "For You" },
  { value: "following", label: "Following" },
  { value: "articles", label: "Articles" },
];

export const Route = createFileRoute("/")({
  validateSearch: (search: Record<string, unknown>): { tab?: FeedTab; topic?: string } => ({
    tab: (["for-you", "following", "articles"] as const).includes(search.tab as FeedTab)
      ? (search.tab as FeedTab)
      : ("for-you" as FeedTab),
    topic: typeof search.topic === "string" ? search.topic : undefined,
  }),
  head: ({ loaderData }) => ({
    meta: [
      { title: "Pixelabs.in — Share thoughts, publish stories" },
      {
        name: "description",
        content:
          "A friendly home for quick thoughts and long-form stories. Post, read, discuss, and publish articles in one place.",
      },
      { property: "og:title", content: "Pixelabs.in — Share thoughts, publish stories" },
      {
        property: "og:description",
        content: "A friendly home for quick thoughts and long-form stories.",
      },
      { property: "og:url", content: "https://web.pixelabs.in/" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "canonical", href: "https://web.pixelabs.in/" },
      // Start the LCP cover image with the document (see the loader note).
      ...(() => {
        const lcpImage = (loaderData as unknown as { lcpImage?: string | null } | undefined)
          ?.lcpImage;
        if (!lcpImage) return [];
        const isUnsplash = lcpImage.includes("images.unsplash.com");
        const base = isUnsplash ? lcpImage.replace(/([?&])w=\d+/, "") : "";
        const joiner = isUnsplash ? (base.includes("?") ? "&" : "?") : "";
        return [
          {
            rel: "preload" as const,
            as: "image" as const,
            href: lcpImage,
            fetchpriority: "high" as const,
            ...(isUnsplash
              ? {
                  imageSrcSet: `${base}${joiner}w=400 400w, ${base}${joiner}w=800 800w, ${base}${joiner}w=1200 1200w`,
                  imageSizes: "(max-width: 768px) 100vw, 768px",
                }
              : {}),
          },
        ];
      })(),
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Pixelabs.in",
          url: "https://web.pixelabs.in/",
          description: "Short thoughts and long-form stories from everyday creators.",
        }),
      },
    ],
  }),
  loaderDeps: ({ search }) => {
    const typedSearch = search as { tab?: FeedTab; topic?: string };
    return { tab: typedSearch.tab ?? "for-you", topic: typedSearch.topic };
  },
  loader: async ({ context, deps }): Promise<{ lcpImage: string | null }> => {
    const { tab, topic } = deps as { tab: FeedTab; topic?: string };
    // Prime the cache on the server so the first paint already contains the feed
    // (big LCP win vs. fetching only after hydration). "following" is per-user,
    // so it stays client-side.
    if (tab === "following") return { lcpImage: null };

    const categoriesPromise = context.queryClient.ensureQueryData({
      queryKey: ["categories"],
      queryFn: fetchCategories,
    });

    let categoryId: string | null = null;
    if (topic) {
      const categories = await categoriesPromise;
      categoryId = categories.find((c) => c.slug === topic)?.id ?? null;
      await context.queryClient.ensureQueryData({
        queryKey: ["feed", tab, categoryId, null],
        queryFn: () => fetchFeed(tab, categoryId, null),
      });
    } else {
      // Parallelize categories and feed queries on default feed visits to eliminate
      // an entire sequential database round-trip during server-side rendering (TTFB win).
      await Promise.all([
        categoriesPromise,
        context.queryClient.ensureQueryData({
          queryKey: ["feed", tab, null, null],
          queryFn: () => fetchFeed(tab, null, null),
        }),
      ]);
    }
    // The first cover image is the Largest Contentful Paint element on mobile.
    // Returning its URL lets head() emit <link rel="preload" as="image"> so the
    // download starts with the document instead of waiting for the parser to
    // reach the feed card (Lighthouse: "resource load delay").
    const primed = context.queryClient.getQueryData<FeedItem[]>(["feed", tab, categoryId, null]);
    const withCover = (primed ?? []).find(
      (it) => typeof (it as { cover_image_url?: unknown }).cover_image_url === "string",
    );
    return {
      lcpImage: (withCover as { cover_image_url?: string } | undefined)?.cover_image_url ?? null,
    };
  },
  component: Index,
});

function Index() {
  const { tab = "for-you" as FeedTab, topic } = Route.useSearch();
  const categories = useQuery({ queryKey: ["categories"], queryFn: fetchCategories });
  const activeCategory = categories.data?.find((c) => c.slug === topic) ?? null;

  // M11: keyset pagination. "olderPages" holds pages the user has already
  // loaded; "cursor" is the created_at of the oldest visible item and the
  // keyset for the next fetch. Reset both whenever the tab or topic changes.
  const [cursor, setCursor] = useState<string | null>(null);
  const [olderPages, setOlderPages] = useState<FeedItem[]>([]);
  useEffect(() => {
    setCursor(null);
    setOlderPages([]);
  }, [tab, topic]);

  const feed = useQuery({
    queryKey: ["feed", tab, activeCategory?.id ?? null, cursor],
    queryFn: () => fetchFeed(tab, activeCategory?.id ?? null, cursor),
  });

  const currentItems = useMemo(() => feed.data ?? [], [feed.data]);

  // Recommendations are pinned to the top of the merged feed, so the last
  // rendered item is NOT necessarily the oldest. The keyset cursor must be
  // the oldest timestamp on the page, and already-seen items are filtered
  // out so a post can never render twice.
  const items = useMemo(() => {
    const all = cursor === null ? currentItems : [...olderPages, ...currentItems];
    const seen = new Set<string>();
    return all.filter((it) => {
      const key = `${it.kind}-${it.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [cursor, currentItems, olderPages]);

  // A page that returns only already-seen posts means we hit the end.
  const reachedEnd =
    currentItems.length === 0 || (cursor !== null && items.length === olderPages.length);

  async function loadMore() {
    if (!currentItems.length || feed.isFetching) return;
    const oldest = currentItems.reduce(
      (min, it) => (it.created_at < min ? it.created_at : min),
      currentItems[0].created_at,
    );
    setOlderPages((prev) => [...prev, ...currentItems]);
    setCursor(oldest);
  }

  return (
    <div className="px-4">
      {/* Accessible landmark heading for screen readers */}
      <h1 className="sr-only">Pixelabs — Share thoughts, publish stories</h1>

      {/* Sticky tab bar + category chips */}
      <div className="sticky top-14 z-20 -mx-4 mb-4 border-b border-border bg-background/90 px-4 backdrop-blur-md lg:top-14">
        <div className="flex gap-1">
          {TABS.map((t) => (
            <Link
              key={t.value}
              to="/"
              search={{ tab: t.value, topic }}
              className={cn(
                "relative flex-1 px-3 py-3 text-center text-sm font-medium transition-colors",
                tab === t.value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
              {tab === t.value && (
                <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary" />
              )}
            </Link>
          ))}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-2.5">
          <Chip active={!topic} tab={tab} to={{ topic: undefined }}>
            All
          </Chip>
          {(categories.data ?? []).map((c) => (
            <Chip key={c.id} active={topic === c.slug} tab={tab} to={{ topic: c.slug }}>
              {c.name}
            </Chip>
          ))}
        </div>
      </div>

      <Composer categories={categories.data ?? []} />

      <div className="mt-4 space-y-3">
        {feed.isPending && (
          <>
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-border bg-card"
              />
            ))}
          </>
        )}
        {feed.isError && (
          <p className="py-10 text-center text-sm text-destructive">
            Couldn't load the feed. Please refresh.
          </p>
        )}
        {items.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border py-14 text-center">
            <p className="text-sm text-muted-foreground">
              {tab === "following"
                ? "Follow some people to fill this tab."
                : "Nothing here yet — be the first to post."}
            </p>
          </div>
        )}
        {items.map((item, i) => (
          <FeedCard key={`${item.kind}-${item.id}`} item={item} priority={i === 0} />
        ))}

        {items.length > 0 && (
          <div className="py-6 text-center">
            {feed.isFetching ? (
              <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
            ) : reachedEnd ? (
              <p className="text-sm text-muted-foreground">You're all caught up.</p>
            ) : (
              <Button variant="outline" size="sm" className="rounded-full" onClick={loadMore}>
                Load more
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function Chip({
  active,
  tab,
  to,
  children,
}: {
  active: boolean;
  tab: FeedTab;
  to: { topic: string | undefined };
  children: React.ReactNode;
}) {
  return (
    <Link
      to="/"
      search={{ tab, topic: to.topic }}
      className={cn(
        "whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
        active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}
