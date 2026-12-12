import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { backfillExistingPostsWithAi, reanalyzePostWithAi } from "@/lib/ai-post-pipeline.functions";
import type { BackfillItemSummary } from "@/lib/ai-post-pipeline.server";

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
type ModPostRow = {
  id: string;
  title: string;
  slug: string;
  author_id: string;
  published: boolean;
  is_private: boolean;
  moderation_locked: boolean;
  created_at: string;
  audience_level?: string | null;
  ai_moderation_score?: number | null;
  ai_metadata?: unknown | null;
};

async function loadPostsForMod(): Promise<{ posts: ModPostRow[]; aiSchemaReady: boolean }> {
  const full = await supabase
    .from("posts")
    .select(
      "id, title, slug, author_id, published, is_private, moderation_locked, created_at, audience_level, ai_moderation_score, ai_metadata",
    )
    .order("created_at", { ascending: false })
    .limit(200);

  if (!full.error) {
    return { posts: (full.data ?? []) as ModPostRow[], aiSchemaReady: true };
  }

  if (
    /column .* does not exist|could not find the .* column|schema cache/i.test(full.error.message)
  ) {
    const core = await supabase
      .from("posts")
      .select("id, title, slug, author_id, published, is_private, moderation_locked, created_at")
      .order("created_at", { ascending: false })
      .limit(200);
    if (core.error) throw new Error(core.error.message);
    return { posts: (core.data ?? []) as ModPostRow[], aiSchemaReady: false };
  }

  throw new Error(full.error.message);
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
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [moderateFlaggedOnBackfill, setModerateFlaggedOnBackfill] = useState(false);
  const [reanalyzingId, setReanalyzingId] = useState<string | null>(null);
  const [backfillResults, setBackfillResults] = useState<BackfillItemSummary[]>([]);
  const stopBackfillRef = useRef(false);

  const modPosts = postsQ.data?.posts ?? [];
  const aiSchemaReady = postsQ.data?.aiSchemaReady ?? true;
  const pendingAiCount = aiSchemaReady
    ? modPosts.filter((p) => p.published && !p.ai_metadata).length
    : 0;

  async function runAiBackfill(reanalyzeAll = false) {
    setBackfillBusy(true);
    stopBackfillRef.current = false;
    setBackfillResults([]);
    let totalProcessed = 0;

    try {
      for (let round = 0; round < 50; round += 1) {
        if (stopBackfillRef.current) break;
        const batch = await backfillExistingPostsWithAi({
          data: {
            limit: 5,
            reanalyze: reanalyzeAll,
            moderateFlagged: moderateFlaggedOnBackfill,
          },
        });
        if (batch.migrationRequired) {
          toast.error("Apply the Supabase AI metadata migration first before running backfill.");
          break;
        }
        if (batch.items.length > 0) {
          setBackfillResults((prev) => [...prev, ...batch.items]);
        }
        totalProcessed += batch.updated;
        if (reanalyzeAll || batch.processed === 0 || batch.remaining === 0) {
          break;
        }
      }
      await postsQ.refetch();
      toast.success(
        `Analyzed ${totalProcessed} existing article(s) with @cf/cloudflare/clairic-flash.`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "AI backfill failed");
    } finally {
      setBackfillBusy(false);
    }
  }

  async function runSingleAiAnalysis(postId: string) {
    setReanalyzingId(postId);
    try {
      const summary = await reanalyzePostWithAi({
        data: { postId, moderateFlagged: moderateFlaggedOnBackfill },
      });
      await postsQ.refetch();
      if (summary.flaggedSpam) {
        toast.warning(
          `Flagged by Clairic-flash: ${summary.flagReason ?? "Policy review recommended."}`,
        );
      } else {
        toast.success(`Analyzed "${summary.title}" (${summary.audienceLevel})`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to analyze post");
    } finally {
      setReanalyzingId(null);
    }
  }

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
        <div className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold">
                Existing Articles AI Enrichment (@cf/cloudflare/clairic-flash)
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Backfill existing published posts with moderation scores, SEO metadata, JSON-LD
                FAQs, key takeaways, technical entities, and related topic tags.
              </p>
            </div>
            {aiSchemaReady && (
              <Badge variant={pendingAiCount > 0 ? "outline" : "secondary"}>
                {pendingAiCount > 0 ? `${pendingAiCount} pending` : "All analyzed"}
              </Badge>
            )}
          </div>

          {!aiSchemaReady && (
            <p className="mt-3 text-xs text-destructive">
              Database columns for AI metadata are not present yet. Apply the latest Supabase
              migration to enable backfill persistence.
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button
              size="sm"
              disabled={backfillBusy || !aiSchemaReady}
              onClick={() => runAiBackfill(false)}
            >
              {backfillBusy ? "Analyzing batch..." : "Analyze pending articles"}
            </Button>
            {backfillBusy && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  stopBackfillRef.current = true;
                }}
              >
                Stop after batch
              </Button>
            )}
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={moderateFlaggedOnBackfill}
                onChange={(e) => setModerateFlaggedOnBackfill(e.target.checked)}
                className="rounded border-border"
              />
              Auto-hold flagged spam posts as private
            </label>
          </div>

          {backfillResults.length > 0 && (
            <ul className="mt-3 space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
              {backfillResults.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground">{item.title}</span>
                  <span>
                    {item.error
                      ? `Error: ${item.error}`
                      : item.flaggedSpam
                        ? `Flagged (${item.flagReason ?? "spam"})`
                        : `${item.audienceLevel} · ${item.tagsCount} tags · ${item.aiStatus}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <h2 className="font-display text-lg font-semibold">Posts ({modPosts.length})</h2>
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
          {modPosts.map((p) => (
            <li key={p.id} className="rounded-md border border-border bg-card p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-medium">{p.title}</div>
                <div className="flex flex-wrap items-center gap-2">
                  {aiSchemaReady &&
                    (p.ai_metadata ? (
                      <>
                        {p.audience_level && <Badge variant="outline">{p.audience_level}</Badge>}
                        {typeof p.ai_moderation_score === "number" &&
                          p.ai_moderation_score >= 0.75 && (
                            <Badge variant="destructive">
                              AI flagged {(p.ai_moderation_score * 100).toFixed(0)}%
                            </Badge>
                          )}
                      </>
                    ) : (
                      <Badge variant="outline">Pending AI</Badge>
                    ))}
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
                {aiSchemaReady && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={reanalyzingId === p.id}
                    onClick={() => runSingleAiAnalysis(p.id)}
                  >
                    {reanalyzingId === p.id
                      ? "Analyzing..."
                      : p.ai_metadata
                        ? "Re-analyze AI"
                        : "Analyze AI"}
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
