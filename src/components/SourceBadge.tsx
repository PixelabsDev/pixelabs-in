import { useAuth } from "@/lib/useAuth";
import { edgeFailure } from "@/lib/content";

/**
 * Author-only data-source indicator. Shows whether the article being
 * displayed was served from the Cloudflare D1 edge cache (green dot,
 * "D1 cache") or straight from Supabase (blue dot, "Supabase"), plus —
 * when Supabase was used — the exact reason the edge read failed.
 * Renders nothing for anyone other than the post's author — it is a
 * debugging aid for the owner, not public information.
 */
export function SourceBadge({
  source,
  authorId,
}: {
  source?: "d1" | "supabase" | null;
  authorId?: string | null;
}) {
  const { user } = useAuth();
  if (!source || !authorId || user?.id !== authorId) return null;
  const fromD1 = source === "d1";
  const reason = !fromD1 && edgeFailure.reason ? ` · ${edgeFailure.reason}` : "";
  return (
    <span
      title={
        fromD1
          ? "Served from the Cloudflare D1 edge cache"
          : `Served directly from Supabase${reason ? ` (${edgeFailure.reason})` : ""}`
      }
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[0.65rem] font-medium text-muted-foreground"
    >
      <span
        aria-hidden
        className={`h-1.5 w-1.5 rounded-full ${fromD1 ? "bg-emerald-500" : "bg-blue-500"}`}
      />
      {fromD1 ? "D1 cache" : `Supabase${reason}`}
    </span>
  );
}
