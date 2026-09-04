import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAllUsers, adminSanctionUser, adminLiftSanction } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/users")({
  component: UsersPage,
});

function UsersPage() {
  const [search, setSearch] = useState("");
  const fetchAll = useServerFn(listAllUsers);
  const liftFn = useServerFn(adminLiftSanction);
  const q = useQuery({
    queryKey: ["admin", "users", search],
    queryFn: () => fetchAll({ data: { search } }),
    retry: 1,
  });

  const users = q.data?.users ?? [];
  const sanctions = q.data?.sanctions ?? [];

  function activeSanction(userId: string) {
    return sanctions.find((s: any) =>
      s.user_id === userId && !s.lifted_at && (!s.expires_at || new Date(s.expires_at) > new Date()),
    );
  }

  async function lift(id: string) {
    try {
      const r: any = await liftFn({ data: { sanctionId: id } });
      await q.refetch();
      toast.success(r?.emailed ? "Sanction lifted — user notified by email" : "Sanction lifted");
    } catch (err: any) {
      toast.error(err?.message ?? "Failed");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Input
          placeholder="Search by username or display name"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-sm"
        />
      </div>
      {q.isPending && <p className="text-sm text-muted-foreground">Loading users…</p>}
      {q.isError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Could not load users</p>
          <p className="mt-1 text-muted-foreground">{(q.error as any)?.message ?? "Unknown error"}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => q.refetch()}>Retry</Button>
        </div>
      )}
      {q.isSuccess && !users.length && <p className="text-sm text-muted-foreground">No users found.</p>}
      <ul className="space-y-2">
        {users.map((u: any) => {
          const s = activeSanction(u.id);
          return (
            <li key={u.id} className="rounded-md border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-medium">{u.display_name ?? u.username}</div>
                  <div className="text-xs text-muted-foreground">@{u.username} · joined {new Date(u.created_at).toLocaleDateString()}</div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {u.verified && <Badge variant="secondary">Verified</Badge>}
                  {u.age_restricted && <Badge variant="outline">18+</Badge>}
                  {s && <Badge variant="destructive">{String(s.type).replace("_"," ")}</Badge>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <SanctionDialog userId={u.id} onDone={() => q.refetch()} />
                {s && <Button size="sm" variant="outline" onClick={() => lift(s.id)}>Lift sanction</Button>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SanctionDialog({ userId, onDone }: { userId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"temp_ban"|"perm_ban"|"age_restrict"|"warning">("warning");
  const [reason, setReason] = useState("");
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const sanctionFn = useServerFn(adminSanctionUser);

  async function submit() {
    setBusy(true);
    try {
      const r: any = await sanctionFn({ data: { userId, type, reason, expiresInDays: type === "temp_ban" ? days : undefined } });
      toast.success(r?.emailed ? "Sanction applied — user notified by email" : "Sanction applied");
      setOpen(false);
      onDone();
    } catch (err: any) {
      toast.error(err?.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="destructive">Apply sanction</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Apply sanction</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as any)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="temp_ban">Temporary ban</SelectItem>
                <SelectItem value="perm_ban">Permanent ban</SelectItem>
                <SelectItem value="age_restrict">Age-restrict (18+)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {type === "temp_ban" && (
            <div className="space-y-1.5">
              <Label>Duration (days)</Label>
              <Input type="number" min={1} max={3650} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label>Reason</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={2000} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? "Applying…" : "Apply"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
