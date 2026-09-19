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
  onPrivacyChange: (next: boolean) => void;
}

export function PostOwnerActions({ postId, slug, isPrivate, onPrivacyChange }: Props) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function togglePrivate() {
    setBusy(true);
    const next = !isPrivate;
    const { error } = await supabase
      .from("posts")
      .update({ is_private: next })
      .eq("id", postId);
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
    <div className="flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={() => navigate({ to: "/edit/$slug", params: { slug } })}
      >
        <Pencil className="mr-1.5 h-4 w-4" /> Edit
      </Button>
      <Button size="sm" variant="outline" onClick={togglePrivate} disabled={busy}>
        {isPrivate ? (
          <><Globe className="mr-1.5 h-4 w-4" /> Make public</>
        ) : (
          <><Lock className="mr-1.5 h-4 w-4" /> Make private</>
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
  );
}
