import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listAllPostsForMod, adminDeletePost } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/posts")({
  component: PostsModPage,
});

function PostsModPage() {
  const fetchAll = useServerFn(listAllPostsForMod);
  const q = useQuery({ queryKey: ["admin", "posts"], queryFn: () => fetchAll(), retry: 1 });

  return (
    <div className="space-y-3">
      <h2 className="font-display text-lg font-semibold">Recent posts</h2>
      {q.isPending && <div className="text-sm text-muted-foreground">Loading…</div>}
      {q.isError && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <p className="font-medium text-destructive">Could not load posts</p>
          <p className="mt-1 text-muted-foreground">{(q.error as any)?.message ?? "Unknown error"}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => q.refetch()}>Retry</Button>
        </div>
      )}
      {q.isSuccess && !q.data.length && <p className="text-sm text-muted-foreground">No posts yet.</p>}
      <ul className="space-y-2">
        {(q.data ?? []).map((p: any) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-card p-4">
            <div>
              <div className="font-medium">{p.title}</div>
              <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                <Badge variant={p.published ? "default" : "outline"}>{p.published ? "Published" : "Draft"}</Badge>
                {p.is_private && <Badge variant="outline">Private</Badge>}
                <span>· {new Date(p.created_at).toLocaleDateString()}</span>
              </div>
            </div>
            <div className="flex gap-2">
              <a href={`/post/${p.slug}`} className="text-sm text-primary hover:underline">View</a>
              <DeleteDialog postId={p.id} title={p.title} onDone={() => q.refetch()} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function DeleteDialog({ postId, title, onDone }: { postId: string; title: string; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const delFn = useServerFn(adminDeletePost);

  async function go() {
    setBusy(true);
    try {
      await delFn({ data: { postId, reason } });
      toast.success("Post deleted");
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
          <AlertDialogTitle>Delete this post?</AlertDialogTitle>
          <AlertDialogDescription>
            Permanently removes "{title}", its comments, and all reactions.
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
