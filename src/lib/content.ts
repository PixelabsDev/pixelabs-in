import { supabase } from "@/integrations/supabase/client";

/**
 * Edge-cached article text (Cloudflare Worker + D1). Public reads hit the
 * Cloudflare edge; anything missing or private falls back to Supabase.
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

/** Full article text from the edge cache; null on any miss/failure. */
export async function fetchPostText(slug: string): Promise<PostTextRow | null> {
  if (!CONTENT_URL) return null;
  try {
    const res = await fetch(`${CONTENT_URL}/posts/${encodeURIComponent(slug)}`);
    if (!res.ok) return null;
    const row = await res.json();
    return row && typeof row.slug === "string" ? (row as PostTextRow) : null;
  } catch {
    return null;
  }
}

/** Light public-articles list from the edge cache; null → caller falls back to Supabase. */
export async function fetchPostList(opts: {
  categoryId?: string | null;
  authorIds?: string[] | null;
  limit?: number;
}): Promise<PostTextRow[] | null> {
  if (!CONTENT_URL) return null;
  if (opts.authorIds && opts.authorIds.length === 0) return [];
  const params = new URLSearchParams();
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.categoryId) params.set("category", opts.categoryId);
  if (opts.authorIds?.length) params.set("authors", opts.authorIds.join(","));
  try {
    const res = await fetch(`${CONTENT_URL}/posts?${params.toString()}`);
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) ? (rows as PostTextRow[]) : null;
  } catch {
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
