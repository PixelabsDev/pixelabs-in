import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/shell/AppShell";
import { Composer } from "@/components/Composer";
import { FeedCard } from "@/components/FeedCard";
import { fetchCategories, fetchFeed, type FeedTab } from "@/lib/feed";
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
  head: () => ({
    meta: [
      { title: "Pixelabs.in — Share thoughts, publish stories" },
      { name: "description", content: "A friendly home for quick thoughts and long-form stories. Post, read, discuss, and publish articles in one place." },
      { property: "og:title", content: "Pixelabs.in — Share thoughts, publish stories" },
      { property: "og:description", content: "A friendly home for quick thoughts and long-form stories." },
      { property: "og:url", content: "https://www.pixelabs.in/" },
      { property: "og:type", content: "website" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Pixelabs.in",
          url: "https://www.pixelabs.in/",
          description: "Short thoughts and long-form stories from everyday creators.",
        }),
      },
    ],
  }),
  loaderDeps: ({ search }) => ({ tab: search.tab ?? ("for-you" as FeedTab), topic: search.topic }),
  loader: async ({ context, deps }) => {
    // Prime the cache on the server so the first paint already contains the feed
    // (big LCP win vs. fetching only after hydration). "following" is per-user,
    // so it stays client-side.
    if (deps.tab === "following") return;
    const categories = await context.queryClient.ensureQueryData({
      queryKey: ["categories"],
      queryFn: fetchCategories,
    });
    const categoryId = categories.find((c) => c.slug === deps.topic)?.id ?? null;
    await context.queryClient.ensureQueryData({
      queryKey: ["feed", deps.tab, categoryId],
      queryFn: () => fetchFeed(deps.tab, categoryId),
    });
  },
  component: Index,
});

function Index() {
  const { tab = "for-you" as FeedTab, topic } = Route.useSearch();
  const categories = useQuery({ queryKey: ["categories"], queryFn: fetchCategories });
  const activeCategory = categories.data?.find((c) => c.slug === topic) ?? null;

  const feed = useQuery({
    queryKey: ["feed", tab, activeCategory?.id ?? null],
    queryFn: () => fetchFeed(tab, activeCategory?.id ?? null),
  });


  return (
    <AppShell>
      <div className="sticky top-[57px] z-20 -mx-4 mb-4 border-b border-border bg-background/90 px-4 backdrop-blur-md lg:-mx-2 lg:px-2">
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
          <Chip active={!topic} tab={tab} to={{ topic: undefined }}>All</Chip>
          {(categories.data ?? []).map((c) => (
            <Chip key={c.id} active={topic === c.slug} tab={tab} to={{ topic: c.slug }}>{c.name}</Chip>
          ))}
        </div>
      </div>

      <Composer categories={categories.data ?? []} />

      <div className="mt-4 space-y-3">
        {feed.isPending && (
          <>
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-2xl border border-border bg-card" />
            ))}
          </>
        )}
        {feed.isError && (
          <p className="py-10 text-center text-sm text-destructive">Couldn't load the feed. Please refresh.</p>
        )}
        {feed.data?.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border py-14 text-center">
            <p className="text-sm text-muted-foreground">
              {tab === "following" ? "Follow some people to fill this tab." : "Nothing here yet — be the first to post."}
            </p>
          </div>
        )}
        {feed.data?.map((item, i) => (
          <FeedCard key={`${item.kind}-${item.id}`} item={item} priority={i === 0} />
        ))}
      </div>
    </AppShell>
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
        active ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
      )}
    >
      {children}
    </Link>
  );
}
