import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AtSign, Check, Copy, UserRoundSearch } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/shell/AppShell";
import { Avatar } from "@/components/Avatar";
import { FollowButton } from "@/components/FollowButton";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { findPeople } from "@/lib/profiles";

export const Route = createFileRoute("/people")({
  validateSearch: (search: Record<string, unknown>) => ({
    q: typeof search.q === "string" && search.q ? search.q : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Find people by user ID — Pixelabs.in" },
      {
        name: "description",
        content:
          "Search any Pixelabs.in member by their @user ID and follow or unfollow them instantly.",
      },
      { property: "og:title", content: "Find people by user ID — Pixelabs.in" },
      {
        property: "og:description",
        content: "Know someone's user ID? Search them on Pixelabs.in and follow with one tap.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PeoplePage,
});

function MyHandleCard() {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);

  const me = useQuery({
    queryKey: ["my-handle", user?.id ?? null],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", user!.id)
        .maybeSingle();
      return (data?.username as string | null) ?? null;
    },
  });

  if (!user || !me.data) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`@${me.data}`);
      setCopied(true);
      toast.success("Your user ID copied");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy");
    }
  };

  return (
    <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-muted/40 p-3.5">
      <AtSign className="h-4 w-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">
          Your user ID — share it so others can find you
        </p>
        <p className="truncate text-sm font-semibold">@{me.data}</p>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="shrink-0 gap-1.5 rounded-full"
        onClick={copy}
      >
        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function PeoplePage() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const [term, setTerm] = useState(q ?? "");

  useEffect(() => setTerm(q ?? ""), [q]);

  useEffect(() => {
    const id = setTimeout(() => {
      const next = term.trim() || undefined;
      if (next !== q) navigate({ to: "/people", search: { q: next }, replace: true });
    }, 300);
    return () => clearTimeout(id);
  }, [term, q, navigate]);

  const results = useQuery({
    queryKey: ["find-people", q],
    enabled: Boolean(q),
    queryFn: () => findPeople(q!),
  });

  return (
    <AppShell>
      <h1 className="font-display text-2xl font-semibold tracking-tight">Find people</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Enter someone&apos;s user ID (@handle) or name to follow or unfollow them — no need to wait
        for a post.
      </p>

      <div className="relative mt-4">
        <UserRoundSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="@username or user ID"
          aria-label="Search people by user ID"
          className="h-11 rounded-xl pl-9"
        />
      </div>

      <MyHandleCard />

      {!q && (
        <p className="mt-6 rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
          Type a user ID to look someone up.
        </p>
      )}

      {q && results.isPending && (
        <div className="mt-4 space-y-2">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-16 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      )}

      {q &&
        results.data &&
        (results.data.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
            No one found for “{q}”.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {results.data.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3.5"
              >
                <Avatar profile={p} className="h-10 w-10" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 truncate text-sm font-semibold">
                    {p.display_name ?? "Writer"}
                    {p.verified && <VerifiedBadge className="h-4 w-4" />}
                  </p>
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
        ))}
    </AppShell>
  );
}
