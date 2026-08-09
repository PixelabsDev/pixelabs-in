import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { notifyComment } from "@/lib/notify.functions";
import { useAuth } from "@/lib/useAuth";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ReactionButtons } from "./ReactionButtons";
import { toast } from "sonner";

interface CommentRow {
  id: string;
  content: string;
  created_at: string;
  author_id: string;
  author: { display_name: string | null; username: string | null; avatar_url: string | null } | null;
}

export function Comments({ postId }: { postId: string }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [content, setContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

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
    const { error } = await supabase
      .from("comments")
      .insert({ post_id: postId, author_id: user.id, content: text });
    setSubmitting(false);
    if (error) return toast.error(error.message);
    void notifyComment({ data: { postId, preview: text.slice(0, 300) } }).catch(() => undefined);
    setContent("");
    load();
  }

  return (
    <section className="mt-16">
      <h2 className="font-display text-lg font-semibold tracking-tight">
        Comments <span className="text-muted-foreground">({comments.length})</span>
      </h2>

      <div className="mt-5">
        {user ? (
          <form onSubmit={submit} className="space-y-3">
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share your thoughts…"
              rows={3}
              maxLength={2000}
              className="resize-none"
            />
            <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                By posting you agree to our{" "}
                <Link to="/guidelines" className="underline underline-offset-4 hover:text-foreground">Community Guidelines</Link>.
              </p>
              <Button type="submit" disabled={submitting || !content.trim()}>
                {submitting ? "Posting…" : "Post comment"}
              </Button>
            </div>
          </form>
        ) : (
          <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            <Link to="/auth" className="font-medium text-foreground underline underline-offset-4">Sign in</Link> to join the conversation.
          </div>
        )}
      </div>

      <ul className="mt-8 space-y-6">
        {loading && <li className="text-sm text-muted-foreground">Loading comments…</li>}
        {!loading && comments.length === 0 && (
          <li className="text-sm text-muted-foreground">Be the first to comment.</li>
        )}
        {comments.map((c) => (
          <li key={c.id} className="border-b border-border pb-6 last:border-b-0">
            <div className="mb-2 flex items-center gap-2 text-sm">
              <span className="font-medium">{c.author?.display_name ?? c.author?.username ?? "Anonymous"}</span>
              <span className="text-muted-foreground">·</span>
              <span className="text-muted-foreground">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</span>
            </div>
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{c.content}</p>
            <div className="mt-3">
              <ReactionButtons target="comment" id={c.id} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
