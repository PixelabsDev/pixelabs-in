import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bell } from "lucide-react";
import { adminOverview } from "@/lib/admin.functions";
import { sendTestPush } from "@/lib/push.functions";
import { enablePushNotifications, isPushEnabled } from "@/lib/push";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/admin/")({
  component: AdminIndex,
});

function AdminIndex() {
  const fetchOverview = useServerFn(adminOverview);
  const q = useQuery({ queryKey: ["admin", "overview"], queryFn: () => fetchOverview() });

  const stats = q.data ?? { openTickets: 0, totalReports: 0, activeSanctions: 0, totalPosts: 0 };
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open tickets" value={stats.openTickets} />
        <Stat label="Reports" value={stats.totalReports} />
        <Stat label="Active sanctions" value={stats.activeSanctions} />
        <Stat label="Posts" value={stats.totalPosts} />
      </div>
      <TestNotification />
    </div>
  );
}

function TestNotification() {
  const testPush = useServerFn(sendTestPush);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setResult(null);
    try {
      if (!(await isPushEnabled())) {
        const res = await enablePushNotifications();
        if (!res.ok) {
          toast.error(res.reason ?? "Enable notifications first");
          setResult(res.reason ?? "Notifications not enabled");
          return;
        }
      }
      const r = await testPush({ data: {} });
      setResult(r.message);
      if (r.sent > 0) toast.success(r.message);
      else toast.error(r.message);
    } catch (e: any) {
      const msg = e?.message ?? "Test notification failed";
      setResult(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <Bell className="mt-0.5 h-4 w-4 text-muted-foreground" />
          <div>
            <div className="text-sm font-medium">Push notification test</div>
            <p className="text-xs text-muted-foreground">
              Sends a test push to your own registered devices to verify delivery.
            </p>
          </div>
        </div>
        <Button size="sm" onClick={run} disabled={busy}>
          {busy ? "Sending…" : "Send test notification"}
        </Button>
      </div>
      {result && <p className="mt-3 text-xs text-muted-foreground">{result}</p>}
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
