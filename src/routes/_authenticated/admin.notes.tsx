import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAllNotesForMod, adminDeleteNote } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/notes")({
  component: NotesModPage,
});

function NotesModPage() {
  const fetchAll = useServerFn(listAllNotesForMod);
  const q = useQuery({
    queryKey: ["admin", "notes"],
    queryFn: () => fetchAll(),
    retry: 1,
  });

  return (
    <div className="space-y-3">
      <h2 className="font-display text-lg font-semibold">Recent notes</h2>
      {q.isPending && <div className="text-sm text-muted-foreground">Loading…</div>}
      {q.isError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Could not load notes</p>
          <p className="mt-1 text-muted-foreground">{(q.error as any)?.message ?? "Unknown error"}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => q.refetch()}>Retry</Button>
        </div>
      )}
      {q.isSuccess && !q.data.length && (
        <p className="text-sm text-muted-foreground">No notes yet.</p>
      )}
      <ul className="space-y-2">
        {(q.data ?? []).map((n: any) => (
          <li key={n.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-border bg-card p-4">
            <div className="min-w-0">
              <div className="line-clamp-3 whitespace-pre-wrap text-sm">{n.body}</div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                {n.is_private && <Badge variant="outline">Private</Badge>}
                <span>· {new Date(n.created_at).toLocaleString()}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <a href={`/note/${n.id}`} className="text-sm text-primary hover:underline">View</a>
              <DeleteNoteDialog noteId={n.id} onDone={() => q.refetch()} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeleteNoteDialog({ noteId, onDone }: { noteId: string; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const delFn = useServerFn(adminDeleteNote);

  async function go() {
    setBusy(true);
    try {
      await delFn({ data: { noteId, reason } });
      toast.success("Note deleted");
      onDone();
    } catch (err: any) {
      toast.error(err?.message ?? "Failed");
    } finally { setBusy(false); }
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant="destructive">Delete</Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this note?</AlertDialogTitle>
          <AlertDialogDescription>
            Permanently removes the note along with its likes and replies.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-1.5">
          <Label>Reason (logged)</Label>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={2000} placeholder="Optional reason for the audit log" />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={go} disabled={busy}>Delete forever</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
