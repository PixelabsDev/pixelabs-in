import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminOverview } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/_admin/")({
  component: AdminIndex,
});

function AdminIndex() {
  const fetchOverview = useServerFn(adminOverview);
  const q = useQuery({ queryKey: ["admin", "overview"], queryFn: () => fetchOverview() });

  const stats = q.data ?? { openTickets: 0, totalReports: 0, activeSanctions: 0, totalPosts: 0 };
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Stat label="Open tickets" value={stats.openTickets} />
      <Stat label="Reports" value={stats.totalReports} />
      <Stat label="Active sanctions" value={stats.activeSanctions} />
      <Stat label="Posts" value={stats.totalPosts} />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 font-display text-3xl font-semibold">{value}</div>
    </div>
  );
}
