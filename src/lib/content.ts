import { supabase } from "@/integrations/supabase/client";
import { getEdgePostText, getEdgePostList } from "@/lib/content-proxy.functions";

/**
 * Edge-cached article text (Cloudflare Worker + D1). Public reads go
 * through the same-origin server relay in content-proxy.functions.ts:
 * direct browser fetches to content.pixelabs.in are blocked by
 * browser/edge policy ("Failed to fetch"), while the server can reach
 * the worker fine.
 */

const CONTENT_URL = (import.meta.env.VITE_CONTENT_URL as string | undefined)?.replace(/\/$/, "") ?? "";

export interface PostTextRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  cover_image_ai: 0 | 1;
  author_id: string | null;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  is_private: 0 | 1;
  reading_minutes: number;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

/**
 * Author-facing debug aid (shown in the source badge): why the most
 * recent edge read fell back to Supabase — null when the edge answered
 * normally.
 */
export const edgeFailure: { reason: string | null } = { reason: null };

/** Full article text from the edge cache; null on any miss/failure. */
export async function fetchPostText(slug: string): Promise<PostTextRow | null> {
  try {
    const out = await getEdgePostText({ data: { slug } });
    if (out && out.ok) {
      edgeFailure.reason = null;
      return out.row as PostTextRow;
    }
    edgeFailure.reason = out ? `edge: HTTP ${out.status}` : "relay error";
    return null;
  } catch (err) {
    edgeFailure.reason = `relay: ${err instanceof Error ? err.message : String(err)}`;
    return null;
  }
}

/** Light public-articles list from the edge cache; null → caller falls back to Supabase. */
export async function fetchPostList(opts: {
  categoryId?: string | null;
  authorIds?: string[] | null;
  limit?: number;
}): Promise<PostTextRow[] | null> {
  if (opts.authorIds && opts.authorIds.length === 0) return [];
  try {
    const out = await getEdgePostList({
      data: {
        category: opts.categoryId ?? null,
        authors: opts.authorIds ?? null,
        limit: opts.limit ?? null,
      },
    });
    if (out && out.ok) {
      edgeFailure.reason = null;
      return out.rows as PostTextRow[];
    }
    edgeFailure.reason = out ? `edge: HTTP ${out.status}` : "relay error";
    return null;
  } catch (err) {
    edgeFailure.reason = `relay: ${err instanceof Error ? err.message : String(err)}`;
    return null;
  }
}

/**
 * Fire-and-forget: refresh (or remove) one article in the edge cache after a
 * write or privacy toggle. The worker verifies the caller's Supabase JWT and
 * reads the current row itself, so nothing unverified is ever trusted. The
 * cache also self-heals on read (live privacy check), so a failed call here
 * only delays the update, never leaks it.
 */
export async function syncPost(slug: string) {
  if (!CONTENT_URL) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    await fetch(`${CONTENT_URL}/sync-slug`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ slug }),
    });
  } catch {
    /* fire-and-forget — the worker's read-time check also purges stale rows */
  }
}
