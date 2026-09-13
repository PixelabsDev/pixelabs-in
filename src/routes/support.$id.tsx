import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export const Route = createFileRoute("/support/$id")({
  head: () => ({
    meta: [
      { title: "Support ticket — Pixelabs.in" },
      { name: "robots", content: "noindex,follow" },
    ],
  }),
  component: TicketView,
  errorComponent: ({ error }) => <div className="p-6 text-sm text-destructive">{error.message}</div>,
  notFoundComponent: () => <div className="p-6">Ticket not found</div>,
});

function TicketView() {
  const { id } = Route.useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Fetch the ticket directly from Supabase.
  // RLS handles visibility: the author sees their own tickets,
  // anyone sees public question/bug tickets.
  const ticketQ = useQuery({
    queryKey: ["ticket", id, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("id, title, body, category, status, is_public, author_id, created_at, updated_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Fetch the replies directly. RLS: author sees own-ticket replies,
  // anyone sees replies on public tickets.
  const repliesQ = useQuery({
    queryKey: ["ticket", "replies", id, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_ticket_replies")
        .select("id, body, is_admin, author_id, created_at")
        .eq("ticket_id", id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!ticketQ.data,
  });

  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [isPubLocal, setIsPubLocal] = useState<boolean | null>(null);

  const ticket = ticketQ.data ?? null;
  const replies = repliesQ.data ?? [];
  const isOwner = !!user && ticket?.author_id === user.id;
  const canReply = isOwner;

  useEffect(() => { if (ticket && isPubLocal === null) setIsPubLocal(!!ticket.is_public); }, [ticket?.id]);

  if (ticketQ.isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!ticket) return <div className="mx-auto max-w-3xl px-5 py-10 text-sm text-muted-foreground">This ticket isn't available.</div>;

  // Post a reply directly via the Supabase client.
  // RLS: "Author can reply to own ticket".
  async function submitReply(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim() || !user) return;
    setBusy(true);
    try {
      const { error } = await supabase.from("support_ticket_replies").insert({
        ticket_id: id,
        author_id: user.id,
        body: reply.trim(),
        is_admin: false,
      });
      if (error) throw error;
      // bump updated_at / status on the ticket
      await supabase
        .from("support_tickets")
        .update({ status: "awaiting_user" })
        .eq("id", id)
        .eq("author_id", user.id);
      setReply("");
      await queryClient.invalidateQueries({ queryKey: ["ticket"] });
      toast.success("Reply posted");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to reply");
    } finally {
      setBusy(false);
    }
  }

  // Toggle public/private directly. RLS: "Author can update own ticket".
  async function togglePublic(next: boolean) {
    setIsPubLocal(next);
    try {
      const { error } = await supabase
        .from("support_tickets")
        .update({ is_public: next })
        .eq("id", id)
        .eq("author_id", user!.id);
      if (error) throw error;
      toast.success(next ? "Ticket is now public" : "Ticket is now private");
    } catch (err: any) {
      setIsPubLocal(!next);
      toast.error(err?.message ?? "Failed to update");
    }
  }

  const canBePublic = ticket.category === "question" || ticket.category === "bug";

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link to="/support" className="text-xs text-muted-foreground hover:text-foreground">← Back to support</Link>
      <header className="mt-3 border-b border-border pb-5">
        <h1 className="font-display text-3xl font-semibold">{ticket.title}</h1>
        <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
          <Badge variant="outline" className="capitalize">{ticket.category.replace("_", " ")}</Badge>
          <Badge variant={ticket.status === "resolved" ? "secondary" : "default"} className="capitalize">{ticket.status.replace("_", " ")}</Badge>
          {ticket.is_public ? <Badge variant="outline">Public</Badge> : <Badge variant="outline">Private</Badge>}
        </div>
      </header>

      {isOwner && canBePublic && (
        <div className="mt-5 flex items-center justify-between rounded-md border border-border bg-card p-4">
          <div className="text-sm">Make this ticket public</div>
          <Switch checked={isPubLocal ?? false} onCheckedChange={togglePublic} />
        </div>
      )}

      <section className="mt-6 space-y-4">
        <Bubble author="You" body={(ticket as any).body ?? ""} when={ticket.created_at} />
        {replies.map((r: any) => (
          <Bubble
            key={r.id}
            author={r.is_admin ? "Pixelabs support" : (r.author_id === user?.id ? "You" : "User")}
            body={r.body}
            when={r.created_at}
            admin={r.is_admin}
          />
        ))}
      </section>

      {canReply ? (
        <form onSubmit={submitReply} className="mt-8 space-y-3">
          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={5} placeholder="Reply…" maxLength={5000} />
          <Button type="submit" disabled={busy || !reply.trim()}>{busy ? "Posting…" : "Post reply"}</Button>
        </form>
      ) : user ? (
        <p className="mt-8 text-sm text-muted-foreground">
          <Link to="/auth" className="text-primary hover:underline">Sign in</Link> to post a reply on your own tickets.
        </p>
      ) : null}
    </main>
  );
}

function Bubble({ author, body, when, admin }: { author: string; body: string; when?: string; admin?: boolean }) {
  return (
    <article className={`rounded-md border p-4 ${admin ? "border-primary/30 bg-primary/5" : "border-border bg-card"}`}>
      <header className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{author}{admin ? " · admin" : ""}</span>
        <span>{when ? new Date(when).toLocaleString() : ""}</span>
      </header>
      <div className="whitespace-pre-wrap text-sm">{body}</div>
    </article>
  );
}
