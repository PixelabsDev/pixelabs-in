import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Lock, MessagesSquare } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { listConversations, listMessageablePeople } from "@/lib/messages-api";
import { decryptFromPeer } from "@/lib/e2ee";
import { useAuth } from "@/lib/useAuth";
import { useDmIdentity } from "@/lib/useDmIdentity";

export const Route = createFileRoute("/_authenticated/messages/")({
  head: () => ({
    meta: [
      { title: "Messages — Pixelabs.in" },
      {
        name: "description",
        content: "Private encrypted messages with people you follow each other on Pixelabs.in.",
      },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Messages — Pixelabs.in" },
      { property: "og:description", content: "Private encrypted conversations on Pixelabs.in." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MessagesPage,
});

function MessagesPage() {
  const { user } = useAuth();
  const dmIdentity = useDmIdentity(user?.id ?? null);
  const conversations = useQuery({
    queryKey: ["dm", user?.id, "conversations"],
    queryFn: () => listConversations(),
    enabled: !!user?.id,
  });
  const [previews, setPreviews] = useState<Record<string, string | null>>({});

  useEffect(() => setPreviews({}), [user?.id]);

  useEffect(() => {
    const list = conversations.data;
    if (!list) return;
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        list.map(async (c) => {
          if (!c.last_e2ee) return [c.partner.id, c.last_message] as const;
          const text = user?.id
            ? await decryptFromPeer(user.id, c.partner_public_key, c.last_ciphertext, c.last_iv)
            : null;
          return [c.partner.id, text] as const;
        }),
      );
      if (!cancelled) setPreviews(Object.fromEntries(entries));
    })();
    return () => {
      cancelled = true;
    };
  }, [conversations.data, user?.id]);
  const people = useQuery({
    queryKey: ["dm", user?.id, "people"],
    queryFn: () => listMessageablePeople(),
    enabled: !!user?.id,
  });

  return (
    <>
      <header className="mb-4">
        <h1 className="font-display text-xl font-semibold tracking-tight">Messages</h1>
        <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" /> End-to-end encrypted on your devices · only with people
          you follow each other
        </p>
      </header>

      {dmIdentity.error && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200"
        >
          {dmIdentity.error}
        </p>
      )}

      <section className="space-y-2">
        {conversations.isPending && (
          <div className="h-20 animate-pulse rounded-2xl border border-border bg-card" />
        )}
        {conversations.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
            No conversations yet.
          </p>
        )}
        {conversations.data?.map((c) => (
          <Link
            key={c.partner.id}
            to="/messages/$username"
            params={{ username: c.partner.username ?? "" }}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 transition-colors hover:border-foreground/15"
          >
            <Avatar profile={c.partner} className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate text-sm font-semibold">
                {c.partner.display_name ?? "Writer"}
                {c.partner.verified && <VerifiedBadge />}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {previews[c.partner.id] ?? (c.last_e2ee ? "Encrypted message" : c.last_message)}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[0.65rem] text-muted-foreground">
                {formatDistanceToNow(new Date(c.last_at), { addSuffix: true })}
              </p>
              {c.unread > 0 && (
                <span className="mt-1 inline-block rounded-full bg-primary px-2 py-0.5 text-[0.65rem] font-semibold text-primary-foreground">
                  {c.unread}
                </span>
              )}
            </div>
          </Link>
        ))}
      </section>

      <section className="mt-6">
        <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
          <MessagesSquare className="h-4 w-4" /> Start a chat
        </h2>
        {people.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-8 text-center text-xs text-muted-foreground">
            You can message someone once you both follow each other.
          </p>
        )}
        <div className="space-y-2">
          {people.data?.map((p) => (
            <Link
              key={p.id}
              to="/messages/$username"
              params={{ username: p.username ?? "" }}
              className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 text-sm transition-colors hover:border-foreground/15"
            >
              <Avatar profile={p} className="h-8 w-8 shrink-0" />
              <span className="flex min-w-0 items-center gap-1 truncate font-medium">
                {p.display_name ?? "Writer"}
                {p.verified && <VerifiedBadge />}
              </span>
              <span className="truncate text-xs text-muted-foreground">@{p.username}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
