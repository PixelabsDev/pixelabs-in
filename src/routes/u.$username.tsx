import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { CalendarDays, Copy, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/shell/AppShell";
import { Avatar } from "@/components/Avatar";
import { FeedCard } from "@/components/FeedCard";
import { FollowButton } from "@/components/FollowButton";
import { BlockButton, useIsBlocked } from "@/components/BlockButton";

import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/useAuth";
import { cn } from "@/lib/utils";
import {
  fetchFollowCounts,
  fetchFollowList,
  fetchProfileByUsername,
  fetchUserArticles,
  fetchUserNotes,
} from "@/lib/profiles";

type Tab = "posts" | "articles" | "replies" | "followers" | "following";
const TABS: { key: Tab; label: string }[] = [
  { key: "posts", label: "Posts" },
  { key: "articles", label: "Articles" },
  { key: "replies", label: "Replies" },
  { key: "followers", label: "Followers" },
  { key: "following", label: "Following" },
];

export const Route = createFileRoute("/u/$username")({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => ({
    tab: TABS.some((t) => t.key === search.tab) ? (search.tab as Tab) : undefined,
  }),
  head: ({ params }) => {
    const title = `@${params.username} — Pixelabs.in`;
    const description = `Posts, articles and activity from @${params.username} on Pixelabs.in.`;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "profile" },
        { property: "og:url", content: `https://web.pixelabs.in/u/${params.username}` },
        { name: "twitter:card", content: "summary" },
      ],
      links: [{ rel: "canonical", href: `https://web.pixelabs.in/u/${params.username}` }],
    };
  },
  component: PublicProfilePage,
});

function PeopleList({ userId, kind }: { userId: string; kind: "followers" | "following" }) {
  const list = useQuery({
    queryKey: ["follow-list", userId, kind],
    queryFn: () => fetchFollowList(userId, kind),
  });

  if (list.isPending) {
    return <div className="h-16 animate-pulse rounded-2xl border border-border bg-card" />;
  }
  if (!list.data?.length) {
    return (
      <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
        No {kind} yet.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      {list.data.map((p) => (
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
  );
}

function PublicProfilePage() {
  const { username } = Route.useParams();
  const { tab } = Route.useSearch();
  const active: Tab = tab ?? "posts";
  const { user } = useAuth();
  const viewerId = user?.id ?? null;
  const navigate = useNavigate();

  const profile = useQuery({
    queryKey: ["public-profile", username],
    queryFn: () => fetchProfileByUsername(username),
  });
  const uid = profile.data?.id ?? null;
  const blocked = useIsBlocked(uid).data ?? false;

  const counts = useQuery({
    queryKey: ["follow-counts", uid],
    enabled: !!uid,
    queryFn: () => fetchFollowCounts(uid!),
  });

  const content = useQuery({
    queryKey: ["profile-content", uid, active, viewerId],
    enabled: !!uid && (active === "posts" || active === "articles" || active === "replies"),
    queryFn: () =>
      active === "articles"
        ? fetchUserArticles(uid!, viewerId)
        : fetchUserNotes(uid!, viewerId, active === "replies" ? "replies" : "posts"),
  });

  if (profile.isPending) {
    return (
      <AppShell>
        <div className="h-40 animate-pulse rounded-2xl border border-border bg-card" />
      </AppShell>
    );
  }

  if (!profile.data) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-border bg-card p-10 text-center">
          <h1 className="font-display text-xl font-semibold">Profile not found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            No one on Pixelabs.in uses @{username}.
          </p>
        </div>
      </AppShell>
    );
  }

  const p = profile.data;

  return (
    <AppShell>
      <header className="rounded-2xl border border-border bg-card p-5">
        <div className="flex items-start gap-4">
          <Avatar profile={p} className="h-16 w-16" />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-1.5 truncate font-display text-xl font-semibold tracking-tight">
              {p.display_name ?? "Writer"}
              {p.verified && <VerifiedBadge className="h-5 w-5" />}
            </h1>
            {p.username && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard
                    .writeText(`@${p.username}`)
                    .then(() => toast.success("User ID copied"))
                    .catch(() => toast.error("Couldn't copy"));
                }}
                aria-label="Copy user ID"
                className="inline-flex max-w-full items-center gap-1 truncate text-sm text-muted-foreground hover:text-foreground"
              >
                @{p.username}
                <Copy className="h-3 w-3 shrink-0" />
              </button>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
            {user && user.id !== p.id && p.username && !blocked && (
              <Button
                size="icon"
                variant="outline"
                className="rounded-full"
                onClick={() => {
                  navigate({ to: "/messages/$username", params: { username: p.username! } });
                }}
                aria-label="Message"
              >
                <MessageCircle className="h-4 w-4" />
              </Button>
            )}
            {!blocked && (
              <FollowButton userId={p.id} size="default" className="gap-1.5 rounded-full" />
            )}
            <BlockButton userId={p.id} size="default" />
          </div>
        </div>
        {blocked && (
          <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            You blocked this person. You can't follow or message them until you unblock.
          </p>
        )}

        {p.bio && <p className="mt-3 whitespace-pre-wrap text-sm text-foreground/90">{p.bio}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" /> Joined{" "}
            {format(new Date(p.created_at), "MMM yyyy")}
          </span>
          <Link
            to="/u/$username"
            params={{ username }}
            search={{ tab: "followers" }}
            className="hover:underline"
          >
            <strong className="text-foreground">{counts.data?.followers ?? 0}</strong> followers
          </Link>
          <Link
            to="/u/$username"
            params={{ username }}
            search={{ tab: "following" }}
            className="hover:underline"
          >
            <strong className="text-foreground">{counts.data?.following ?? 0}</strong> following
          </Link>
        </div>
      </header>

      <nav className="mt-4 flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            to="/u/$username"
            params={{ username }}
            search={{ tab: t.key === "posts" ? undefined : t.key }}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              active === t.key
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card hover:bg-muted",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <div className="mt-4 space-y-3">
        {(active === "followers" || active === "following") && (
          <PeopleList userId={p.id} kind={active} />
        )}

        {active !== "followers" && active !== "following" && (
          <>
            {content.isPending &&
              [0, 1].map((i) => (
                <div
                  key={i}
                  className="h-32 animate-pulse rounded-2xl border border-border bg-card"
                />
              ))}
            {!content.isPending && !content.data?.length && (
              <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
                Nothing here yet.
              </p>
            )}
            {content.data?.map((item) => (
              <FeedCard key={`${item.kind}-${item.id}`} item={item} />
            ))}
          </>
        )}
      </div>
    </AppShell>
  );
}
