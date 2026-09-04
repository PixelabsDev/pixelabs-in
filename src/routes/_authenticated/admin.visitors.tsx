import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { adminListVisits } from "@/lib/visitors.functions";

export const Route = createFileRoute("/_authenticated/admin/visitors")({
  component: AdminVisitors,
});

function AdminVisitors() {
  const fetchVisits = useServerFn(adminListVisits);
  const q = useQuery({ queryKey: ["admin", "visitors"], queryFn: () => fetchVisits(), retry: 1 });

  if (q.isPending) return <p className="text-sm text-muted-foreground">Loading visits…</p>;
  if (q.isError) {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
        <p className="font-medium text-destructive">Could not load visits</p>
        <p className="mt-1 text-muted-foreground">{(q.error as any)?.message ?? "Unknown error"}</p>
        <button className="mt-3 text-primary underline underline-offset-2" onClick={() => q.refetch()}>Retry</button>
      </div>
    );
  }
  const rows = q.data ?? [];
  if (!rows.length) return <p className="text-sm text-muted-foreground">No visits recorded yet.</p>;

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Latest {rows.length} visits. Precise coordinates appear only when the visitor allowed location access.
      </p>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead className="bg-muted/40 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">User</th>
              <th className="px-3 py-2">IP</th>
              <th className="px-3 py-2">Approx. place</th>
              <th className="px-3 py-2">Precise location</th>
              <th className="px-3 py-2">Page</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border align-top">
                <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                  {new Date(r.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2">{r.userName ?? <span className="text-muted-foreground">Guest</span>}</td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs">{r.ip ?? "—"}</td>
                <td className="px-3 py-2">
                  {[r.city, r.region, r.country].filter(Boolean).join(", ") || "—"}
                  {r.timezone && <div className="text-xs text-muted-foreground">{r.timezone}</div>}
                </td>
                <td className="px-3 py-2">
                  {r.precise && r.latitude != null && r.longitude != null ? (
                    <a
                      className="text-primary underline underline-offset-2"
                      href={`https://www.google.com/maps?q=${r.latitude},${r.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {r.latitude.toFixed(5)}, {r.longitude.toFixed(5)}
                      {r.accuracy_m != null && (
                        <span className="ml-1 text-xs text-muted-foreground">±{Math.round(r.accuracy_m)}m</span>
                      )}
                    </a>
                  ) : (
                    <span className="text-muted-foreground">Not shared</span>
                  )}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground">{r.path ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
