import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { TrendingUp, Sparkles, Users } from "lucide-react";
import { fetchTrendingCategories, fetchFeaturedArticles, fetchSuggestedPeople } from "@/lib/feed";
import { useAuth } from "@/lib/useAuth";
import { Avatar } from "@/components/Avatar";
import { FollowButton } from "@/components/FollowButton";

function Panel({ title, icon: Icon, children }: { title: string; icon: React.ElementType; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4">
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="h-4 w-4 text-primary" /> {title}
      </h2>
      <div className="mt-3 space-y-2.5">{children}</div>
    </section>
  );
}

export function RightSidebar() {
  const { user } = useAuth();
  const trending = useQuery({ queryKey: ["trending-topics"], queryFn: fetchTrendingCategories });
  const featured = useQuery({ queryKey: ["featured-articles"], queryFn: fetchFeaturedArticles });
  const people = useQuery({
    queryKey: ["suggested-people", user?.id ?? null],
    queryFn: () => fetchSuggestedPeople(user?.id ?? null),
  });

  return (
    <aside className="sticky top-[73px] flex max-h-[calc(100vh-89px)] flex-col gap-4 overflow-y-auto pb-6">
      <Panel title="Trending topics" icon={TrendingUp}>
        {(trending.data ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">No trends yet — start a conversation.</p>
        )}
        {(trending.data ?? []).map((t) => (
          <Link
            key={t.slug}
            to="/explore"
            search={{ topic: t.slug }}
            className="flex items-center justify-between rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted"
          >
            <span className="truncate font-medium">#{t.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{t.count}</span>
          </Link>
        ))}
      </Panel>

      <Panel title="Featured articles" icon={Sparkles}>
        {(featured.data ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing published yet.</p>
        )}
        {(featured.data ?? []).map((a) => (
          <Link
            key={a.id}
            to="/post/$slug"
            params={{ slug: a.slug }}
            className="block rounded-lg px-2 py-1.5 text-sm leading-snug transition-colors hover:bg-muted"
          >
            <span className="line-clamp-2 font-medium">{a.title}</span>
          </Link>
        ))}
      </Panel>

      <Panel title="Suggested people" icon={Users}>
        {(people.data ?? []).length === 0 && (
          <p className="text-sm text-muted-foreground">No one to suggest right now.</p>
        )}
        {(people.data ?? []).map((p) => (
          <div key={p.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
            <Avatar profile={p} className="h-8 w-8 shrink-0" />
            {p.username ? (
              <Link to="/u/$username" params={{ username: p.username }} search={{ tab: undefined }} className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium hover:underline">{p.display_name ?? "Writer"}</p>
                <p className="truncate text-xs text-muted-foreground">@{p.username}</p>
              </Link>
            ) : (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.display_name ?? "Writer"}</p>
                <p className="truncate text-xs text-muted-foreground">@user</p>
              </div>
            )}
            <FollowButton userId={p.id} className="h-7 shrink-0 gap-1 rounded-full px-2.5 text-xs" />
          </div>
        ))}
        <Link to="/people" search={{ q: undefined }} className="mt-1 block rounded-lg px-2 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
          Find someone by user ID →
        </Link>
      </Panel>


      <p className="px-2 text-xs text-muted-foreground">
        <Link to="/terms" className="hover:text-foreground">Terms</Link> ·{" "}
        <Link to="/privacy" className="hover:text-foreground">Privacy</Link> ·{" "}
        <Link to="/guidelines" className="hover:text-foreground">Guidelines</Link> ·{" "}
        <Link to="/support" className="hover:text-foreground">Support</Link>
      </p>
    </aside>
  );
}
