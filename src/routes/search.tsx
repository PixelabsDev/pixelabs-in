import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import { AppShell } from "@/components/shell/AppShell";
import { Avatar } from "@/components/Avatar";
import { FeedCard } from "@/components/FeedCard";
import { FollowButton } from "@/components/FollowButton";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/useAuth";
import { searchEverything } from "@/lib/profiles";
import { semanticSearchArticles } from "@/lib/semantic-search";

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Search — Pixelabs.in" },
      { name: "description", content: "Search posts, articles and people across Pixelabs.in." },
      { property: "og:title", content: "Search — Pixelabs.in" },
      {
        property: "og:description",
        content: "Find posts, articles and developers on Pixelabs.in.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [term, setTerm] = useState(q ?? "");

  useEffect(() => setTerm(q ?? ""), [q]);

  useEffect(() => {
    const id = setTimeout(() => {
      const next = term.trim() || undefined;
      if (next !== q) navigate({ to: "/search", search: { q: next }, replace: true });
    }, 350);
    return () => clearTimeout(id);
  }, [term, q, navigate]);

  const results = useQuery({
    queryKey: ["search", q, user?.id ?? null],
    enabled: Boolean(q),
    queryFn: () => searchEverything(q!, user?.id ?? null),
  });

  // Semantic (AI, meaning-based) matches over published posts. Runs alongside
  // the keyword search; on failure it silently falls back to keyword results.
  const semantic = useQuery({
    queryKey: ["search-semantic", q],
    enabled: Boolean(q && q.trim().length >= 3),
    queryFn: () => semanticSearchArticles(q!),
    retry: false,
    staleTime: 60_000,
  });

  const keywordItems = results.data?.items ?? [];
  const semanticItems = semantic.data ?? [];
  const semanticIds = new Set(semanticItems.map((i) => i.id));
  // Semantic matches first, then keyword results that weren't already included.
  const items = [
    ...semanticItems,
    ...keywordItems.filter((i) => i.kind !== "article" || !semanticIds.has(i.id)),
  ];

  return (
    <AppShell>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Search</h1>
      <div className="relative mt-3">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Search posts, articles and people"
          className="h-11 rounded-xl pl-9"
        />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Know someone's user ID?{" "}
        <Link
          to="/people"
          search={{ q: undefined }}
          className="font-medium text-foreground hover:underline"
        >
          Find people by @user ID
        </Link>
      </p>

      {!q && (
        <p className="mt-6 rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
          Start typing to search Pixelabs.in.
        </p>
      )}

      {q && results.isPending && (
        <div className="mt-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      )}

      {q && results.data && (
        <div className="mt-5 space-y-6">
          {results.data.people.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                People
              </h2>
              <div className="space-y-2">
                {results.data.people.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5"
                  >
                    <Avatar profile={p} className="h-10 w-10" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{p.display_name ?? "Writer"}</p>
                      {p.username && (
                        <Link
                          to="/u/$username"
                          params={{ username: p.username }}
                          search={{ tab: undefined }}
                          className="truncate text-xs text-muted-foreground hover:underline"
                        >
                          @{p.username}
                        </Link>
                      )}
                    </div>
                    <FollowButton userId={p.id} />
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Posts & articles
            </h2>
            {items.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
                No matches for “{q}”.
              </p>
            ) : (
              <div className="space-y-3">
                {items.map((item) => (
                  <FeedCard key={`${item.kind}-${item.id}`} item={item} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
