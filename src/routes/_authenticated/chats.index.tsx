import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Lock, MessageCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { AppShell } from "@/components/shell/AppShell";
import { Avatar } from "@/components/Avatar";
import { VerifiedBadge } from "@/components/VerifiedBadge";
import { listConversations } from "@/lib/chats";

export const Route = createFileRoute("/_authenticated/chats/")({
  head: () => ({
    meta: [
      { title: "Chats — Pixelabs.in" },
      { name: "description", content: "Your conversations on Pixelabs.in." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ChatsPage,
});

function ChatsPage() {
  const conversations = useQuery({
    queryKey: ["chats", "list"],
    queryFn: () => listConversations(),
  });

  return (
    <AppShell>
      <header className="mb-4">
        <h1 className="font-display text-xl font-semibold tracking-tight">Chats</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Simple text conversations with people on Pixelabs.in.
        </p>
      </header>

      <section className="space-y-2">
        {conversations.isLoading && (
          <div className="h-20 animate-pulse rounded-2xl border border-border bg-card" />
        )}
        {conversations.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">
            No chats yet. Visit someone's profile and tap Message to start.
          </p>
        )}
        {conversations.data?.map((c) => (
          <Link
            key={c.id}
            to="/chats/$conversationId"
            params={{ conversationId: c.id }}
            className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3 transition-colors hover:border-foreground/15"
          >
            <Avatar profile={c.partner} className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1 truncate text-sm font-semibold">
                {c.partner.display_name ?? "Writer"}
                {c.partner.verified && <VerifiedBadge />}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {c.last_message ?? "No messages yet"}
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-[0.65rem] text-muted-foreground">
                {c.last_message_at
                  ? formatDistanceToNow(new Date(c.last_message_at), { addSuffix: true })
                  : ""}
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
    </AppShell>
  );
}
