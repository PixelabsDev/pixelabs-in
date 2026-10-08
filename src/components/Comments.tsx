import { useEffect, useState } from "react";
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
  author: { display_name: string | null; username: string | null; avatar_url: string | null } | null;
}

// Content-Moderation-Model (DistilBERT v3) on its own always-on host.
// The previous host (Render free tier) slept when idle, so the first comment
// after a quiet spell waited on a cold start. This one runs 24/7, so the call
// is a plain round trip. Same API: POST {text} -> {score}.
const MODERATION_URL = "https://moderation.pixelabs.in/moderate";

async function looksToxic(text: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch(MODERATION_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return false; // fail-open: the database layer still checks
    const data = await res.json();
    return typeof data.score === "number" && data.score >= 0.9;
  } catch {
    return false; // fail-open: the database layer still checks
  }
}

export function Comments({ postId }: { postId: string }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("comments")
      .select("id, content, created_at, author_id")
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
        r.author = p ? { display_name: p.display_name, username: p.username, avatar_url: p.avatar_url } : null;
      });
    }
    setComments(rows);
    setLoading(false);
  }

  useEffect(() => { load(); /* eslint-disable-next-line */ }, [postId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    const text = content.trim();
    if (!text) return;
    if (text.length > 2000) return toast.error("Comment too long");
    setSubmitting(true);
    if (await looksToxic(text)) {
      setSubmitting(false);
      return toast.error(
        "Comment blocked: auto-moderation flagged this as toxic. Please rephrase.",
      );
    }
    const { error } = await supabase
      .from("comments")
      .insert({ post_id: postId, author_id: user.id, content: text });
    setSubmitting(false);
    if (error) return toast.error(error.message);
    setContent("");
    load();
  }

  async function deleteComment(commentId: string) {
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
  }

  return (
    <div>
      <h2 className="mb-4 font-display text-xl font-semibold tracking-tight">
        Comments ({comments.length})
      </h2>

      {user ? (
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
      ) : (
        <p className="mb-6 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          <Link to="/auth" className="underline">Sign in</Link> to join the conversation.
        </p>
      )}

      {loading && <p className="text-sm text-muted-foreground">Loading comments…</p>}
      {!loading && comments.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Be the first to comment.
        </p>
      )}
      {comments.map((c) => (
        <div key={c.id} className="mb-4 rounded-xl border border-border bg-card p-4">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-sm">
              {c.author?.username ? (
                <Link
                  to="/u/$username"
                  params={{ username: c.author.username }}
                  className="truncate font-medium hover:underline"
                >
                  {c.author?.display_name ?? c.author?.username ?? "Anonymous"}
                </Link>
              ) : (
                <span className="truncate font-medium">
                  {c.author?.display_name ?? "Anonymous"}
                </span>
              )}
              <span className="shrink-0 text-muted-foreground">·</span>
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {user && user.id !== c.author_id && (
                <ReportDialog targetType="comment" targetId={c.id} />
              )}
              {user?.id === c.author_id && (
                <button
                  type="button"
                  onClick={() => deleteComment(c.id)}
                  disabled={deletingId === c.id}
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
      ))}
    </div>
  );
}
