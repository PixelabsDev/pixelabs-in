import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { syncPost } from "@/lib/content";
import { Pencil, Trash2, Lock, Globe } from "lucide-react";

interface Props {
  postId: string;
  slug: string;
  isPrivate: boolean;
  /** Set by a moderator. A locked post cannot be made public by its author. */
  locked?: boolean;
  moderationReason?: string | null;
  onPrivacyChange: (next: boolean) => void;
}

export function PostOwnerActions({
  postId,
  slug,
  isPrivate,
  locked = false,
  moderationReason = null,
  onPrivacyChange,
}: Props) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function togglePrivate() {
    if (locked) {
      toast.error(
        "A moderator set this post to private, so you can't make it public. You can appeal at hello@pixelabs.in.",
      );
      return;
    }
    setBusy(true);
    const next = !isPrivate;
    const { error } = await supabase.from("posts").update({ is_private: next }).eq("id", postId);
    setBusy(false);
    if (error) return toast.error(error.message);
    onPrivacyChange(next);
    syncPost(slug);
    toast.success(next ? "Post set to private" : "Post is now public");
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from("posts").delete().eq("id", postId);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Post deleted");
    syncPost(slug);
    navigate({ to: "/" });
  }

  return (
    <div className="space-y-3">
      {locked && (
        <div className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <div className="font-medium">A moderator set this post to private.</div>
          {moderationReason && (
            <div className="mt-1 text-muted-foreground">Reason: {moderationReason}</div>
          )}
          <div className="mt-1 text-muted-foreground">
            Your post is kept, and only you can see it. To ask for it to be restored, email{" "}
            <strong>hello@pixelabs.in</strong> with this link — see our{" "}
            <a href="/guidelines" className="underline underline-offset-2">
              Community Guidelines
            </a>
            .
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigate({ to: "/edit/$slug", params: { slug } })}
        >
          <Pencil className="mr-1.5 h-4 w-4" /> Edit
        </Button>
        <Button size="sm" variant="outline" onClick={togglePrivate} disabled={busy || locked}>
          {locked ? (
            <>
              <Lock className="mr-1.5 h-4 w-4" /> Locked by moderation
            </>
          ) : isPrivate ? (
            <>
              <Globe className="mr-1.5 h-4 w-4" /> Make public
            </>
          ) : (
            <>
              <Lock className="mr-1.5 h-4 w-4" /> Make private
            </>
          )}
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="destructive">
              <Trash2 className="mr-1.5 h-4 w-4" /> Delete
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete this post permanently?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes the post, its comments, and all reactions. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={remove} disabled={busy}>
                Delete forever
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
