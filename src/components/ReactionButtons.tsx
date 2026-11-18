import { ThumbsUp, ThumbsDown } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";

type Target = "post" | "comment";

export function ReactionButtons({
  target,
  id,
  commentId,
}: {
  target?: Target;
  id?: string;
  commentId?: string;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Backward compatibility: Comments.tsx renders <ReactionButtons commentId={c.id} />
  // using the wrong prop name. Treat a commentId with no id as a comment target so
  // the existing call sites keep working, and so a missing id never produces a
  // `comment_id=eq.undefined` (400) request that breaks crawler rendering.
  const effectiveTarget: Target = commentId && !id ? "comment" : (target ?? "post");
  const effectiveId = id ?? commentId;

  const [up, setUp] = useState(0);
  const [down, setDown] = useState(0);
  const [mine, setMine] = useState<-1 | 0 | 1>(0);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    if (!effectiveId) return;
    const query =
      effectiveTarget === "post"
        ? supabase.from("post_reactions").select("value,user_id,post_id").eq("post_id", effectiveId)
        : supabase
            .from("comment_reactions")
            .select("value,user_id,comment_id")
            .eq("comment_id", effectiveId);
    const { data } = await query;
    if (!data) return;
    setUp(data.filter((r) => r.value === 1).length);
    setDown(data.filter((r) => r.value === -1).length);
    if (user) {
      const m = data.find((r) => r.user_id === user.id);
      setMine((m?.value as -1 | 1) ?? 0);
    } else setMine(0);
  }

  useEffect(() => {
    if (effectiveId) refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveId, user?.id]);

  async function react(value: 1 | -1) {
    if (!effectiveId || !user) {
      if (!user) {
        toast.info("Sign in to react");
        navigate({ to: "/auth" });
      }
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      if (mine === value) {
        if (effectiveTarget === "post") {
          await supabase
            .from("post_reactions")
            .delete()
            .eq("post_id", effectiveId)
            .eq("user_id", user.id);
        } else {
          await supabase
            .from("comment_reactions")
            .delete()
            .eq("comment_id", effectiveId)
            .eq("user_id", user.id);
        }
      } else {
        if (effectiveTarget === "post") {
          await supabase
            .from("post_reactions")
            .upsert(
              { post_id: effectiveId, user_id: user.id, value },
              { onConflict: "post_id,user_id" },
            );
        } else {
          await supabase
            .from("comment_reactions")
            .upsert(
              { comment_id: effectiveId, user_id: user.id, value },
              { onConflict: "comment_id,user_id" },
            );
        }
      }
      await refresh();
      // Keep the feed ordered (liked -> top, disliked -> bottom) without
      // waiting for a remount: refresh the feed queries right away.
      if (effectiveTarget === "post") {
        void queryClient.invalidateQueries({ queryKey: ["feed"] });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-1">
      <button
        onClick={() => react(1)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors",
          mine === 1 ? "bg-primary text-primary-foreground" : "hover:bg-muted",
        )}
        aria-label={`Like (${up})`}
      >
        <ThumbsUp className="h-3.5 w-3.5" />
        <span className="tabular-nums">{up}</span>
      </button>
      <button
        onClick={() => react(-1)}
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm transition-colors",
          mine === -1 ? "bg-foreground text-background" : "hover:bg-muted",
        )}
        aria-label={`Dislike (${down})`}
      >
        <ThumbsDown className="h-3.5 w-3.5" />
        <span className="tabular-nums">{down}</span>
      </button>
    </div>
  );
}
