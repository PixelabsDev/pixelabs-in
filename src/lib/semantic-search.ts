import { supabase } from "@/integrations/supabase/client";
import type { ArticleItem, FeedAuthor } from "@/lib/feed";
import { readingMinutes } from "@/lib/feed";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;
const PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;

interface SemanticRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string | null;
  cover_image_url: string | null;
  published_at: string | null;
  created_at: string | null;
  author_id: string;
  is_private: boolean;
  category_name: string | null;
  category_slug: string | null;
  similarity: number;
}

/** Embed the raw search query via the search-embed edge function (bge-m3). */
async function embedQuery(query: string): Promise<number[]> {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/search-embed`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      // NOTE: sb_publishable_ keys are opaque strings, NOT JWTs — sending them
      // as a Bearer token gets the request rejected at the gateway. The apikey
      // header alone is enough (search-embed runs with verify_jwt=false).
      apikey: PUBLISHABLE_KEY,
    },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`search-embed failed (${res.status})`);
  const data = await res.json();
  if (!Array.isArray(data?.embedding)) throw new Error("No embedding returned");
  return data.embedding as number[];
}

/**
 * Semantic (meaning-based) search over published posts. Uses the same bge-m3
 * embeddings as the recommendation engine, so Hindi/Hinglish queries match
 * English articles. Returns [] for short queries or when nothing clears the
 * similarity bar — callers should merge with keyword results.
 */
export async function semanticSearchArticles(query: string, limit = 8): Promise<ArticleItem[]> {
  const q = query.trim();
  if (q.length < 3) return [];

  const vector = await embedQuery(q);
  const { data, error } = await supabase.rpc("search_posts_semantic", {
    p_query_embedding: `[${vector.join(",")}]`,
    p_limit: limit,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as SemanticRow[];
  if (rows.length === 0) return [];

  const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));
  const { data: authors } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, verified")
    .in("id", authorIds);
  const authorMap = new Map(((authors ?? []) as FeedAuthor[]).map((a) => [a.id, a]));

  return rows
    .filter((r) => r.published_at || r.created_at)
    .map((r): ArticleItem => ({
      kind: "article",
      id: r.id,
      created_at: r.published_at ?? r.created_at!,
      author_id: r.author_id,
      author: authorMap.get(r.author_id) ?? null,
      slug: r.slug,
      title: r.title,
      excerpt: r.excerpt,
      cover_image_url: r.cover_image_url,
      is_private: r.is_private,
      category: r.category_name ? { name: r.category_name, slug: r.category_slug ?? "" } : null,
      comment_count: 0,
      reading_minutes: readingMinutes(r.content ?? ""),
    }));
}
