import { ThumbsUp, ThumbsDown } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";

type Target = "post" | "comment";

export function ReactionButtons({ target, id }: { target: Target; id: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const table = (target === "post" ? "post_reactions" : "comment_reactions") as
    | "post_reactions"
    | "comment_reactions";
  const idCol = target === "post" ? "post_id" : "comment_id";

  const [up, setUp] = useState(0);
  const [down, setDown] = useState(0);
  const [mine, setMine] = useState<-1 | 0 | 1>(0);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const { data } = await (supabase.from(table) as any)
      .select("value,user_id," + idCol)
      .eq(idCol, id);
    if (!data) return;
    setUp(data.filter((r: any) => r.value === 1).length);
    setDown(data.filter((r: any) => r.value === -1).length);
    if (user) {
      const m = data.find((r: any) => r.user_id === user.id);
      setMine(((m?.value as -1 | 1) ?? 0));
    } else setMine(0);
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.id]);

  async function react(value: 1 | -1) {
    if (!user) {
      toast.info("Sign in to react");
      navigate({ to: "/auth" });
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      if (mine === value) {
        await (supabase.from(table) as any).delete().eq(idCol, id).eq("user_id", user.id);
      } else {
        const row: Record<string, unknown> = { user_id: user.id, value };
        row[idCol] = id;
        await (supabase.from(table) as any).upsert(row, { onConflict: `${idCol},user_id` });
      }
      await refresh();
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
        aria-label="Like"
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
        aria-label="Dislike"
      >
        <ThumbsDown className="h-3.5 w-3.5" />
        <span className="tabular-nums">{down}</span>
      </button>
    </div>
  );
}
