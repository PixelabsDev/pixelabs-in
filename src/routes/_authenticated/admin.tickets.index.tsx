import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAllTickets } from "@/lib/admin.functions";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/admin/tickets/")({
  component: TicketsPage,
});

function TicketsPage() {
  const fetchAll = useServerFn(listAllTickets);
  const q = useQuery({ queryKey: ["admin", "tickets"], queryFn: () => fetchAll() });
  const tickets = q.data ?? [];

  return (
    <div className="space-y-3">
      <h2 className="font-display text-lg font-semibold">All tickets</h2>
      {q.isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}
      {!q.isLoading && !tickets.length && <div className="text-sm text-muted-foreground">No tickets yet.</div>}
      <ul className="space-y-2">
        {tickets.map((t) => (
          <li key={t.id}>
            <Link
              to="/admin/tickets/$id"
              params={{ id: t.id }}
              className="flex items-start justify-between gap-3 rounded-md border border-border bg-card p-4 transition-colors hover:bg-muted"
            >
              <div>
                <div className="font-medium">{t.title}</div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                  <Badge variant="outline" className="capitalize">{t.category.replace("_"," ")}</Badge>
                  <Badge variant={t.status === "resolved" ? "secondary" : "default"} className="capitalize">{t.status.replace("_"," ")}</Badge>
                  {!t.is_public && <Badge variant="outline">Private</Badge>}
                </div>
              </div>
              <div className="text-xs text-muted-foreground">{new Date(t.updated_at).toLocaleDateString()}</div>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
