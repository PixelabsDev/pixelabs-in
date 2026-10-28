import React, { useEffect, useState, useCallback } from "react";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ReactionButtons } from "./ReactionButtons";
import { ReportDialog } from "./ReportDialog";
import { toast } from "sonner";

interface CommentRow {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  /** Hidden rows are only returned to their author or an admin. */
  is_hidden: boolean | null;
  moderation_state: string | null;
  moderation_score: number | null;
  author: {
    display_name: string | null;
    username: string | null;
    avatar_url: string | null;
  } | null;
}

// Scoring is done by the database, synchronously, inside the INSERT trigger —
// the verdict is already on the row we get back. That means a toxic comment is
// never visible for even a moment, a clean one appears with no delay, and the
// browser no longer has to reach the model itself (which used to fail open and
// let a comment through before the sweep caught it).

import type { User } from "@supabase/supabase-js";

// ⚡ Bolt Optimization:
// Extracted CommentComposer to isolate the text input state.
// Previously, typing in the textarea caused the entire Comments component
// (and the full list of comments) to re-render on every keystroke.
// This prevents O(N) re-renders, significantly reducing input lag.
function CommentComposer({
  postId,
  user,
  onPosted,
}: {
  postId: string;
  user: User;
  onPosted: () => void;
}) {
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const text = content.trim();
    if (!text) return;
    if (text.length > 2000) return toast.error("Comment too long");
    setSubmitting(true);
    const { data, error } = await supabase
      .from("comments")
      .insert({ post_id: postId, author_id: user.id, content: text })
      .select("id, is_hidden, moderation_state, moderation_score")
      .single();
    setSubmitting(false);
    if (error) return toast.error(error.message);
    setContent("");
    const row = data as { is_hidden: boolean | null } | null;
    if (row?.is_hidden) {
      toast.error(
        "Your comment was hidden by auto-moderation — it was flagged as toxic or abusive. Only you can see it.",
      );
    } else {
      toast.success("Comment posted");
    }
    onPosted();
  }

  return (
    <form onSubmit={submit} className="mb-6 space-y-2">
      <Textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Share your thoughts…"
        rows={3}
        maxLength={2000}
        className="resize-none"
      />
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          By posting you agree to our{" "}
          <Link to="/guidelines" className="underline hover:text-foreground">
            Community Guidelines.
          </Link>
        </p>
        <Button type="submit" size="sm" disabled={submitting || !content.trim()}>
          {submitting ? "Posting…" : "Post comment"}
        </Button>
      </div>
    </form>
  );
}

export function Comments({ postId }: { postId: string }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("comments")
      .select("id, content, created_at, author_id, is_hidden, moderation_state, moderation_score")
      .eq("post_id", postId)
      .order("created_at", { ascending: false });
    if (error) {
      toast.error(error.message);
      setComments([]);
      setLoading(false);
      return;
    }
    const rows = (data ?? []).map((c) => ({ ...c, author: null })) as CommentRow[];
    const ids = Array.from(new Set(rows.map((r) => r.author_id)));
    if (ids.length) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name, username, avatar_url")
        .in("id", ids);
      const map = new Map((profs ?? []).map((p) => [p.id, p]));
      rows.forEach((r) => {
        const p = map.get(r.author_id);
        r.author = p
          ? { display_name: p.display_name, username: p.username, avatar_url: p.avatar_url }
          : null;
      });
    }
    setComments(rows);
    setLoading(false);
  }, [postId]);

  useEffect(() => {
    load();
  }, [load]);

  const deleteComment = useCallback(
    async (commentId: string) => {
      setDeletingId(commentId);
      const { error } = await supabase
        .from("comments")
        .delete()
        .eq("id", commentId)
        .eq("author_id", user!.id);
      setDeletingId(null);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Comment deleted");
      load();
    },
    [user, load],
  );

  return (
    <div>
      <h2 className="mb-4 font-display text-xl font-semibold tracking-tight">
        Comments ({comments.length})
      </h2>

      {user ? (
        <CommentComposer postId={postId} user={user} onPosted={load} />
      ) : (
        <p className="mb-6 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          <Link to="/auth" className="underline">
            Sign in
          </Link>{" "}
          to join the conversation.
        </p>
      )}

      {loading && <p className="text-sm text-muted-foreground">Loading comments…</p>}
      {!loading && comments.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Be the first to comment.
        </p>
      )}
      {comments.map((c) => (
        <CommentItem
          key={c.id}
          comment={c}
          currentUserId={user?.id}
          isDeleting={deletingId === c.id}
          onDelete={deleteComment}
        />
      ))}
    </div>
  );
}

// ⚡ Bolt Optimization:
// Extracted CommentItem and wrapped it in React.memo().
// Previously, mapping over comments directly in the render function caused all
// comments to re-render whenever the parent Comments component re-rendered
// (e.g. when state like `deletingId` changed).
// Expected Impact: Prevents O(N) re-renders for large comment threads, reducing CPU usage.
const CommentItem = React.memo(function CommentItem({
  comment: c,
  currentUserId,
  isDeleting,
  onDelete,
}: {
  comment: CommentRow;
  currentUserId: string | undefined;
  isDeleting: boolean;
  onDelete: (id: string) => void;
}) {
  return (
    <div
      className={`mb-4 rounded-xl border bg-card p-4 ${
        c.is_hidden ? "border-destructive/40" : "border-border"
      }`}
    >
      {c.is_hidden && (
        <div className="mb-3 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs">
          <div className="font-medium text-destructive">
            Hidden from other readers — auto-moderation flagged this comment.
          </div>
          <div className="mt-1 text-muted-foreground">
            Reason: toxic or abusive language
            {typeof c.moderation_score === "number"
              ? ` (score ${c.moderation_score.toFixed(2)}, threshold 0.90)`
              : ""}
            . It is visible only to you. If you think this is a mistake, email{" "}
            <strong>hello@pixelabs.in</strong> — see our{" "}
            <Link to="/guidelines" className="underline hover:text-foreground">
              Community Guidelines
            </Link>
            .
          </div>
        </div>
      )}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-sm">
          {c.author?.username ? (
            <Link
              to="/u/$username"
              params={{ username: c.author.username }}
              search={{ tab: undefined }}
              className="truncate font-medium hover:underline"
            >
              {c.author?.display_name ?? c.author?.username ?? "Anonymous"}
            </Link>
          ) : (
            <span className="truncate font-medium">{c.author?.display_name ?? "Anonymous"}</span>
          )}
          <span className="shrink-0 text-muted-foreground">·</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {currentUserId && currentUserId !== c.author_id && (
            <ReportDialog targetType="comment" targetId={c.id} />
          )}
          {currentUserId === c.author_id && (
            <button
              type="button"
              onClick={() => onDelete(c.id)}
              disabled={isDeleting}
              aria-label="Delete comment"
              title="Delete comment"
              className="shrink-0 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{c.content}</p>
      <ReactionButtons commentId={c.id} />
    </div>
  );
});
