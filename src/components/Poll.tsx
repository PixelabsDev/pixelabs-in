import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";

export interface PollOption {
  id: string;
  label: string;
  position: number;
}

async function fetchPoll(noteId: string, uid: string | null) {
  const [options, votes] = await Promise.all([
    supabase
      .from("poll_options")
      .select("id, label, position")
      .eq("note_id", noteId)
      .order("position"),
    supabase.from("poll_votes").select("option_id, user_id").eq("note_id", noteId),
  ]);
  const rows = (options.data ?? []) as PollOption[];
  const tally = new Map<string, number>();
  (votes.data ?? []).forEach((v) => tally.set(v.option_id, (tally.get(v.option_id) ?? 0) + 1));
  const mine = uid ? ((votes.data ?? []).find((v) => v.user_id === uid)?.option_id ?? null) : null;
  return {
    options: rows,
    counts: tally,
    total: (votes.data ?? []).length,
    myOptionId: mine as string | null,
  };
}

export function Poll({ noteId }: { noteId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const { data } = useQuery({
    queryKey: ["poll", noteId, user?.id ?? null],
    queryFn: () => fetchPoll(noteId, user?.id ?? null),
  });

  if (!data || data.options.length === 0) return null;
  const revealed = Boolean(data.myOptionId);

  async function vote(optionId: string) {
    if (!user) return toast.error("Sign in to vote.");
    if (busy) return;
    setBusy(optionId);
    try {
      const { error } = await supabase
        .from("poll_votes")
        .upsert(
          { note_id: noteId, user_id: user.id, option_id: optionId },
          { onConflict: "note_id,user_id" },
        );
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ["poll", noteId] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't record your vote");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mt-3 space-y-2" onClick={(e) => e.preventDefault()}>
      {data.options.map((o) => {
        const count = data.counts.get(o.id) ?? 0;
        const pct = data.total ? Math.round((count / data.total) * 100) : 0;
        const mine = data.myOptionId === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void vote(o.id);
            }}
            className="relative block w-full overflow-hidden rounded-xl border border-border px-3 py-2 text-left text-sm transition-colors hover:border-foreground/25"
          >
            {revealed && (
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 bg-primary/12"
                style={{ width: `${pct}%` }}
              />
            )}
            <span className="relative flex items-center gap-2">
              {busy === o.id ? (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
              ) : mine ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
              ) : null}
              <span
                className={
                  mine ? "min-w-0 flex-1 truncate font-semibold" : "min-w-0 flex-1 truncate"
                }
              >
                {o.label}
              </span>
              {revealed && <span className="shrink-0 text-xs text-muted-foreground">{pct}%</span>}
            </span>
          </button>
        );
      })}
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <BarChart3 className="h-3.5 w-3.5" />
        {data.total} {data.total === 1 ? "vote" : "votes"}
        {!revealed && " · tap an option to vote"}
      </p>
    </div>
  );
}
