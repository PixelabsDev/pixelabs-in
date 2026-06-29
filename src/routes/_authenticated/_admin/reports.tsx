import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAllReports, adminResolveReport } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/_admin/reports")({
  component: ReportsPage,
});

function ReportsPage() {
  const fetchAll = useServerFn(listAllReports);
  const resolveFn = useServerFn(adminResolveReport);
  const q = useQuery({ queryKey: ["admin", "reports"], queryFn: () => fetchAll() });

  async function setStatus(id: string, status: string) {
    try {
      await resolveFn({ data: { reportId: id, status } });
      await q.refetch();
      toast.success(`Marked ${status}`);
    } catch (err: any) {
      toast.error(err?.message ?? "Failed");
    }
  }

  return (
    <div className="space-y-3">
      <h2 className="font-display text-lg font-semibold">User reports</h2>
      {q.isLoading && <div className="text-sm text-muted-foreground">Loading…</div>}
      {!q.isLoading && !(q.data ?? []).length && <div className="text-sm text-muted-foreground">No reports.</div>}
      <ul className="space-y-2">
        {(q.data ?? []).map((r: any) => (
          <li key={r.id} className="rounded-md border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-medium">{r.reason ?? "Report"}</div>
              <Badge variant={r.status === "open" ? "default" : "secondary"} className="capitalize">{r.status ?? "open"}</Badge>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {r.target_type} {r.target_id ? `· ${String(r.target_id).slice(0, 8)}…` : ""} ·{" "}
              {new Date(r.created_at).toLocaleString()}
            </div>
            {r.details && <p className="mt-2 whitespace-pre-wrap text-sm">{r.details}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setStatus(r.id, "actioned")}>Actioned</Button>
              <Button size="sm" variant="outline" onClick={() => setStatus(r.id, "dismissed")}>Dismiss</Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
