import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/admin/moderation")({
  component: ModerationPage,
});

type HiddenComment = {
  id: string;
  content: string;
  created_at: string;
  author_name: string;
  moderation_score: number | null;
  moderation_state: string | null;
};

type ReportedComment = {
  report_id: string;
  comment_id: string | null;
  reason: string | null;
  created_at: string;
  content: string | null;
  is_hidden: boolean | null;
  moderation_state: string | null;
  moderation_score: number | null;
};

async function loadHidden(): Promise<HiddenComment[]> {
  const { data, error } = await supabase
    .from("comments")
    .select("id, content, created_at, author_id, moderation_score, moderation_state")
    .eq("is_hidden", true)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const ids = Array.from(new Set(rows.map((r) => r.author_id)));
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name, username")
      .in("id", ids);
    for (const p of profs ?? []) {
      names.set(p.id, p.display_name ?? p.username ?? "Anonymous");
    }
  }
  return rows.map((r) => ({
    id: r.id,
    content: r.content,
    created_at: r.created_at,
    moderation_score: r.moderation_score,
    moderation_state: r.moderation_state,
    author_name: names.get(r.author_id) ?? "Anonymous",
  }));
}

async function loadReported(): Promise<ReportedComment[]> {
  const { data, error } = await supabase
    .from("reports")
    .select("id, target_id, reason, created_at")
    .eq("target_type", "comment")
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const ids = rows.map((r) => r.target_id).filter(Boolean) as string[];
  const byId = new Map<
    string,
    {
      id: string;
      content: string | null;
      is_hidden: boolean | null;
      moderation_state: string | null;
      moderation_score: number | null;
    }
  >();
  if (ids.length) {
    const { data: cs } = await supabase
      .from("comments")
      .select("id, content, is_hidden, moderation_state, moderation_score")
      .in("id", Array.from(new Set(ids)));
    for (const c of cs ?? []) byId.set(c.id, c);
  }
  return rows.map((r) => {
    const c = r.target_id ? byId.get(r.target_id) : undefined;
    return {
      report_id: r.id,
      comment_id: (r.target_id as string) ?? null,
      reason: r.reason,
      created_at: r.created_at,
      content: c?.content ?? "(comment deleted)",
      is_hidden: c?.is_hidden ?? null,
      moderation_state: c?.moderation_state ?? null,
      moderation_score: c?.moderation_score ?? null,
    };
  });
}

/**
 * Admins may read every post (RLS: "Admins can view all posts"), so the
 * dashboard reads them with the signed-in browser client — the same way the
 * comments and reports sections below already work. Writes go through the
 * admin UPDATE policy on posts; the decision is recorded in moderation_log.
 */
async function loadPostsForMod() {
  const { data, error } = await supabase
    .from("posts")
    .select("id, title, slug, author_id, published, is_private, moderation_locked, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return data ?? [];
}

/** Record a moderation decision so there is an audit trail. */
async function logModeration(
  action: string,
  targetId: string,
  reason: string | null,
  targetType = "post",
) {
  const uid = await currentUserId();
  if (!uid) return;
  await supabase.from("moderation_log").insert({
    admin_id: uid,
    action,
    target_type: targetType,
    target_id: targetId,
    reason,
  });
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user?.id ?? null;
}

function StateBadge({ state, score }: { state: string | null; score: number | null }) {
  if (state === "toxic")
    return <Badge variant="destructive">toxic {score !== null ? score.toFixed(2) : ""}</Badge>;
  if (state === "clean")
    return <Badge variant="secondary">clean {score !== null ? score.toFixed(2) : ""}</Badge>;
  return <Badge variant="outline">{state ?? "unknown"}</Badge>;
}

function ModerationPage() {
  const hiddenQ = useQuery({ queryKey: ["admin", "moderation", "hidden"], queryFn: loadHidden });
  const reportedQ = useQuery({
    queryKey: ["admin", "moderation", "reported"],
    queryFn: loadReported,
  });
  const postsQ = useQuery({ queryKey: ["admin", "moderation", "posts"], queryFn: loadPostsForMod });

  async function setHidden(commentId: string, hide: boolean) {
    const { error } = await supabase
      .from("comments")
      .update({ is_hidden: hide })
      .eq("id", commentId);
    if (error) return toast.error(error.message);
    toast.success(hide ? "Comment hidden" : "Comment restored");
    await Promise.all([hiddenQ.refetch(), reportedQ.refetch()]);
  }

  async function removeComment(commentId: string) {
    const { error } = await supabase.from("comments").delete().eq("id", commentId);
    if (error) return toast.error(error.message);
    toast.success("Comment deleted");
    await Promise.all([hiddenQ.refetch(), reportedQ.refetch()]);
  }

  // Preferred takedown for spam and promotional posts: hide it, keep the work.
  async function setPostVisibility(postId: string, isPrivate: boolean) {
    const reason = window.prompt(
      isPrivate
        ? "Reason (saved in the moderation log). The post leaves the feed, search and Google; the author keeps it."
        : "Reason for making this post public again?",
      isPrivate ? "Promotional/SEO content — Terms section 6" : "",
    );
    if (reason === null) return;
    const { error } = await supabase
      .from("posts")
      .update({
        is_private: isPrivate,
        // A takedown is a lock, not a suggestion: the author cannot flip it
        // back (a restrictive RLS policy refuses it server-side too).
        moderation_locked: isPrivate,
        moderation_reason: isPrivate ? reason || null : null,
      })
      .eq("id", postId);
    if (error) return toast.error(error.message);
    await logModeration(
      isPrivate ? "post_made_private" : "post_made_public",
      postId,
      reason || null,
    );
    toast.success(isPrivate ? "Post is now private" : "Post is public again");
    await postsQ.refetch();
  }

  async function removePost(postId: string) {
    if (!window.confirm("Delete this post permanently? The author loses it — prefer Make private."))
      return;
    const { error } = await supabase.from("posts").delete().eq("id", postId);
    if (error) return toast.error(error.message);
    await logModeration("post_deleted", postId, null);
    toast.success("Post deleted");
    await postsQ.refetch();
  }

  async function resolve(reportId: string, status: string) {
    const { error } = await supabase.from("reports").update({ status }).eq("id", reportId);
    if (error) return toast.error(error.message);
    await logModeration(`report_${status}`, reportId, null, "report");
    toast.success(`Marked ${status}`);
    await reportedQ.refetch();
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold">Posts ({postsQ.data?.length ?? 0})</h2>
        <p className="text-xs text-muted-foreground">
          Take spam, promotional or SEO posts out of public view without destroying the author's
          work. A private post leaves the feed, search and the sitemap, and its page stops rendering
          for anyone but its author — search engines can no longer read or index it. Prefer this
          over Delete.
        </p>
        {postsQ.isLoading && <div className="text-sm text-muted-foreground">Loading...</div>}
        {postsQ.error && (
          <div className="text-sm text-destructive">{(postsQ.error as Error).message}</div>
        )}
        <ul className="space-y-2">
          {(postsQ.data ?? []).map((p) => (
            <li key={p.id} className="rounded-md border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium">{p.title}</div>
                <div className="flex items-center gap-2">
                  {p.moderation_locked && <Badge variant="destructive">locked by moderation</Badge>}
                  <Badge variant={p.is_private ? "secondary" : "outline"}>
                    {p.is_private ? "private" : "public"}
                  </Badge>
                </div>
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                /post/{p.slug} · created {new Date(p.created_at).toLocaleString()}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {p.is_private ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setPostVisibility(p.id, false)}
                  >
                    Make public
                  </Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setPostVisibility(p.id, true)}>
                    Make private
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive"
                  onClick={() => removePost(p.id)}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold">
          Hidden comments ({hiddenQ.data?.length ?? 0})
        </h2>
        <p className="text-xs text-muted-foreground">
          Auto-hidden by moderation (score 0.9 or higher, or wordlist) or hidden manually. Restoring
          a toxic one records it as a false positive for future retraining.
        </p>
        {hiddenQ.isLoading && <div className="text-sm text-muted-foreground">Loading...</div>}
        {hiddenQ.error && (
          <div className="text-sm text-destructive">{(hiddenQ.error as Error).message}</div>
        )}
        {!hiddenQ.isLoading && !(hiddenQ.data ?? []).length && (
          <div className="text-sm text-muted-foreground">No hidden comments.</div>
        )}
        <ul className="space-y-2">
          {(hiddenQ.data ?? []).map((c) => (
            <li key={c.id} className="rounded-md border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium">{c.author_name}</div>
                <StateBadge state={c.moderation_state} score={c.moderation_score} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {new Date(c.created_at).toLocaleString()}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{c.content}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setHidden(c.id, false)}>
                  Restore
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive"
                  onClick={() => {
                    if (window.confirm("Delete this comment permanently?")) removeComment(c.id);
                  }}
                >
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <h2 className="font-display text-lg font-semibold">
          Reported comments ({reportedQ.data?.length ?? 0})
        </h2>
        <p className="text-xs text-muted-foreground">
          Open user reports on comments. Hiding a clean comment records it as a false negative for
          future retraining.
        </p>
        {reportedQ.isLoading && <div className="text-sm text-muted-foreground">Loading...</div>}
        {reportedQ.error && (
          <div className="text-sm text-destructive">{(reportedQ.error as Error).message}</div>
        )}
        {!reportedQ.isLoading && !(reportedQ.data ?? []).length && (
          <div className="text-sm text-muted-foreground">No open comment reports.</div>
        )}
        <ul className="space-y-2">
          {(reportedQ.data ?? []).map((r) => (
            <li key={r.report_id} className="rounded-md border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">{r.reason ?? "Report"}</div>
                <StateBadge state={r.moderation_state} score={r.moderation_score} />
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {new Date(r.created_at).toLocaleString()}
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm">{r.content}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.comment_id && !r.is_hidden && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setHidden(r.comment_id!, true)}
                  >
                    Hide comment
                  </Button>
                )}
                {r.comment_id && r.is_hidden && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setHidden(r.comment_id!, false)}
                  >
                    Restore comment
                  </Button>
                )}
                {r.comment_id && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-destructive"
                    onClick={() => {
                      if (window.confirm("Delete this comment permanently?"))
                        removeComment(r.comment_id!);
                    }}
                  >
                    Delete
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => resolve(r.report_id, "actioned")}
                >
                  Actioned
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => resolve(r.report_id, "dismissed")}
                >
                  Dismiss
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
