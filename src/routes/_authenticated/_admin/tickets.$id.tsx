import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminGetTicket, adminReplyToTicket, adminSetTicketStatus } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/_admin/tickets/$id")({
  component: AdminTicketDetail,
});

function AdminTicketDetail() {
  const { id } = Route.useParams();
  const fetchTicket = useServerFn(adminGetTicket);
  const replyFn = useServerFn(adminReplyToTicket);
  const setStatusFn = useServerFn(adminSetTicketStatus);

  const q = useQuery({ queryKey: ["admin", "ticket", id], queryFn: () => fetchTicket({ data: { id } }) });
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);

  if (q.isLoading) return <div className="text-sm text-muted-foreground">Loading…</div>;
  if (!q.data) return <div className="text-sm text-muted-foreground">Ticket not found.</div>;

  const { ticket, replies } = q.data;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim()) return;
    setBusy(true);
    try {
      await replyFn({ data: { ticketId: id, body: reply.trim() } });
      setReply("");
      await q.refetch();
      toast.success("Reply sent");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to reply");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: "open"|"awaiting_user"|"resolved") {
    try {
      await setStatusFn({ data: { ticketId: id, status } });
      await q.refetch();
      toast.success(`Marked ${status.replace("_"," ")}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Failed");
    }
  }

  return (
    <div>
      <Link to="/admin/tickets" className="text-xs text-muted-foreground hover:text-foreground">← All tickets</Link>
      <header className="mt-3 border-b border-border pb-4">
        <h2 className="font-display text-2xl font-semibold">{ticket.title}</h2>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="outline" className="capitalize">{ticket.category.replace("_"," ")}</Badge>
          <Badge variant={ticket.status === "resolved" ? "secondary" : "default"} className="capitalize">{ticket.status.replace("_"," ")}</Badge>
          {!ticket.is_public && <Badge variant="outline">Private</Badge>}
        </div>
      </header>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => setStatus("open")}>Mark open</Button>
        <Button size="sm" variant="outline" onClick={() => setStatus("awaiting_user")}>Awaiting user</Button>
        <Button size="sm" onClick={() => setStatus("resolved")}>Resolve</Button>
      </div>

      <section className="mt-6 space-y-3">
        <Bubble author={`Author (${ticket.author_id.slice(0, 8)}…)`} body={ticket.body} when={ticket.created_at} />
        {replies.map((r: any) => (
          <Bubble key={r.id} author={r.is_admin ? "Admin" : `User (${r.author_id.slice(0,8)}…)`} body={r.body} when={r.created_at} admin={r.is_admin} />
        ))}
      </section>

      <form onSubmit={submit} className="mt-6 space-y-3">
        <Textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={5} placeholder="Reply to user…" maxLength={5000} />
        <Button type="submit" disabled={busy || !reply.trim()}>{busy ? "Posting…" : "Post admin reply"}</Button>
      </form>
    </div>
  );
}

function Bubble({ author, body, when, admin }: { author: string; body: string; when?: string; admin?: boolean }) {
  return (
    <article className={`rounded-md border p-4 ${admin ? "border-primary/30 bg-primary/5" : "border-border bg-card"}`}>
      <header className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
        <span className="font-medium text-foreground">{author}</span>
        <span>{when ? new Date(when).toLocaleString() : ""}</span>
      </header>
      <div className="whitespace-pre-wrap text-sm">{body}</div>
    </article>
  );
}
