import { supabase } from "@/integrations/supabase/client";
import { fetchPostList } from "@/lib/content";

export interface FeedAuthor {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  verified?: boolean;
}

export interface NoteItem {
  kind: "note";
  id: string;
  created_at: string;
  author_id: string;
  author: FeedAuthor | null;
  body: string;
  image_urls: string[];
  is_private: boolean;
  category: { name: string; slug: string } | null;
  like_count: number;
  reply_count: number;
  repost_count: number;
}

export interface ArticleItem {
  kind: "article";
  id: string;
  created_at: string;
  author_id: string;
  author: FeedAuthor | null;
  slug: string;
  title: string;
  excerpt: string | null;
  cover_image_url: string | null;
  cover_image_ai?: boolean;
  is_private: boolean;
  category: { name: string; slug: string } | null;
  comment_count: number;
  reading_minutes: number;
  /** Which layer served this row: the Cloudflare D1 cache or Supabase. */
  source?: "d1" | "supabase";
}

export type FeedItem = NoteItem | ArticleItem;

export interface Category {
  id: string;
  name: string;
  slug: string;
}

export type FeedTab = "for-you" | "following" | "articles";

function sortDesc(items: FeedItem[]) {
  return items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

async function attachAuthors(items: FeedItem[]) {
  const ids = Array.from(new Set(items.map((i) => i.author_id).filter(Boolean)));
  if (!ids.length) return;
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, verified")
    .in("id", ids);
  const map = new Map((data ?? []).map((p) => [p.id, p as FeedAuthor]));
  items.forEach((i) => {
    i.author = map.get(i.author_id) ?? null;
  });
}

export async function fetchCategories(): Promise<Category[]> {
  const { data } = await supabase.from("categories").select("id, name, slug").order("name");
  return (data ?? []) as Category[];
}

async function fetchNotes(opts: {
  uid: string | null;
  categoryId: string | null;
  authorIds?: string[] | null;
  before?: string | null;
}): Promise<NoteItem[]> {
  let q = supabase
    .from("notes")
    .select(
      "id, body, image_urls, created_at, author_id, is_private, category:categories(name, slug)",
    )
    .is("parent_id", null)
    .order("created_at", { ascending: false })
    .limit(30);
  // M11: keyset pagination — fetch the page strictly older than the cursor.
  if (opts.before) q = q.lt("created_at", opts.before);

  if (opts.uid) q = q.or(`is_private.eq.false,author_id.eq.${opts.uid}`);
  else q = q.eq("is_private", false);
  if (opts.categoryId) q = q.eq("category_id", opts.categoryId);
  if (opts.authorIds) {
    if (!opts.authorIds.length) return [];
    q = q.in("author_id", opts.authorIds);
  }

  const { data, error } = await q;
  if (error) throw error;

  const rows = (data ?? []).map((r): NoteItem => ({
    kind: "note",
    id: r.id,
    created_at: r.created_at,
    author_id: r.author_id,
    author: null,
    body: r.body,
    image_urls: r.image_urls ?? [],
    is_private: r.is_private,
    category: (r as { category: { name: string; slug: string } | null }).category ?? null,
    like_count: 0,
    reply_count: 0,
    repost_count: 0,
  }));

  // M10: counts come from a database-side RPC instead of fetching every
  // like/repost/reply row and counting them in JS.
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    const { data: counts } = await supabase.rpc("get_note_counts", { p_ids: ids });
    const countMap = new Map(
      (
        (counts ?? []) as Array<{
          note_id: string;
          like_count: number;
          reply_count: number;
          repost_count: number;
        }>
      ).map((c) => [c.note_id, c]),
    );
    rows.forEach((r) => {
      const c = countMap.get(r.id);
      r.like_count = Number(c?.like_count ?? 0);
      r.reply_count = Number(c?.reply_count ?? 0);
      r.repost_count = Number(c?.repost_count ?? 0);
    });
  }
  return rows;
}

export function readingMinutes(text: string) {
  return Math.max(1, Math.round(text.trim().split(/\s+/).length / 220));
}

async function attachCommentCounts(rows: ArticleItem[]) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return;
  // M10: comment counts via RPC instead of fetching every comment row.
  const { data: counts } = await supabase.rpc("get_post_comment_counts", { p_ids: ids });
  const map = new Map(
    ((counts ?? []) as Array<{ post_id: string; comment_count: number }>).map((c) => [
      c.post_id,
      c,
    ]),
  );
  rows.forEach((r) => (r.comment_count = Number(map.get(r.id)?.comment_count ?? 0)));
}

async function fetchArticles(opts: {
  uid: string | null;
  categoryId: string | null;
  authorIds?: string[] | null;
  before?: string | null;
}): Promise<ArticleItem[]> {
  // Public article metadata comes from the Cloudflare D1 edge cache —
  // Supabase is only queried for the user's own private posts and counts.
  let cached = await fetchPostList({ categoryId: opts.categoryId, authorIds: opts.authorIds });
  if (cached) {
    // M11: keyset pagination — drop rows at or newer than the cursor.
    if (opts.before) {
      cached = cached.filter((r) => {
        const createdAt = r.published_at ?? r.created_at;
        return createdAt !== null && createdAt < opts.before!;
      });
    }
    // The D1 cache is a snapshot and can serve stale rows for posts that
    // were made private/unpublished/deleted after caching. Verify against
    // Supabase (RLS) so only posts this viewer may see are listed.
    {
      const ids = cached.map((r) => r.id);
      if (ids.length) {
        const { data: vis } = await supabase.from("posts").select("id, is_private").in("id", ids);
        const visMap = new Map(
          ((vis ?? []) as Array<{ id: string; is_private: boolean | null }>).map((v) => [
            v.id,
            !!v.is_private,
          ]),
        );
        cached = cached.filter((r) => {
          if (!visMap.has(r.id)) return false;
          const priv = visMap.get(r.id) ? 1 : 0;
          r.is_private = priv;
          // A private post stays visible only to its author (not admins).
          return !priv || r.author_id === opts.uid;
        });
      }
    }
    const rows: ArticleItem[] = cached.flatMap((r): ArticleItem[] => {
      const createdAt = r.published_at ?? r.created_at;
      if (!createdAt || !r.author_id) return [];
      return [
        {
          kind: "article",
          source: "d1",
          id: r.id,
          created_at: createdAt,
          author_id: r.author_id,
          author: null,
          slug: r.slug,
          title: r.title,
          excerpt: r.excerpt,
          cover_image_url: r.cover_image_url,
          cover_image_ai: !!r.cover_image_ai,
          is_private: !!r.is_private,
          category: r.category_name ? { name: r.category_name, slug: r.category_slug ?? "" } : null,
          comment_count: 0,
          reading_minutes: r.reading_minutes ?? 1,
        },
      ];
    });
    // The signed-in user's own private posts stay in Supabase (RLS-protected).
    if (opts.uid) {
      let priv = supabase
        .from("posts")
        .select(
          "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, published_at, created_at, author_id, is_private, category:categories(name, slug)",
        )
        .eq("published", true)
        .eq("is_private", true)
        .eq("author_id", opts.uid)
        .order("published_at", { ascending: false })
        .limit(30);
      if (opts.before) priv = priv.lt("published_at", opts.before);
      if (opts.categoryId) priv = priv.eq("category_id", opts.categoryId);
      const { data: mine } = await priv;
      for (const r of mine ?? []) {
        if (rows.some((x) => x.id === r.id)) continue;
        rows.push({
          kind: "article",
          source: "supabase",
          id: r.id,
          created_at: r.published_at ?? r.created_at,
          author_id: r.author_id,
          author: null,
          slug: r.slug,
          title: r.title,
          excerpt: r.excerpt,
          cover_image_url: r.cover_image_url,
          cover_image_ai: !!(r as { cover_image_ai?: boolean }).cover_image_ai,
          is_private: true,
          category: (r as { category: { name: string; slug: string } | null }).category ?? null,
          comment_count: 0,
          reading_minutes: readingMinutes(r.content ?? ""),
        });
      }
    }
    await attachCommentCounts(rows);
    return rows;
  }
  return fetchArticlesFromSupabase(opts);
}

async function fetchArticlesFromSupabase(opts: {
  uid: string | null;
  categoryId: string | null;
  authorIds?: string[] | null;
  before?: string | null;
}): Promise<ArticleItem[]> {
  let q = supabase
    .from("posts")
    .select(
      "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, published_at, created_at, author_id, is_private, category:categories(name, slug)",
    )
    .eq("published", true)
    .order("published_at", { ascending: false })
    .limit(30);
  if (opts.before) q = q.lt("published_at", opts.before);

  if (opts.uid) q = q.or(`is_private.eq.false,author_id.eq.${opts.uid}`);
  else q = q.eq("is_private", false);
  if (opts.categoryId) q = q.eq("category_id", opts.categoryId);
  if (opts.authorIds) {
    if (!opts.authorIds.length) return [];
    q = q.in("author_id", opts.authorIds);
  }

  const { data, error } = await q;
  if (error) throw error;

  const rows = (data ?? []).map((r): ArticleItem => ({
    kind: "article",
    source: "supabase",
    id: r.id,
    created_at: r.published_at ?? r.created_at,
    author_id: r.author_id,
    author: null,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    cover_image_url: r.cover_image_url,
    cover_image_ai: !!(r as { cover_image_ai?: boolean }).cover_image_ai,
    is_private: r.is_private,
    category: (r as { category: { name: string; slug: string } | null }).category ?? null,
    comment_count: 0,
    reading_minutes: readingMinutes(r.content ?? ""),
  }));

  await attachCommentCounts(rows);
  return rows;
}

// Recommendation engine: posts similar to what the user has liked,
// bookmarked, or reposted (cosine similarity over pgvector embeddings
// generated by the embed-post edge function + Cloudflare Workers AI).
interface RecPost {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string | null;
  cover_image_url: string | null;
  cover_image_ai?: boolean;
  published_at: string | null;
  created_at: string;
  author_id: string;
  is_private: boolean;
  category_id: string | null;
  similarity: number;
}

async function fetchRecommendedArticles(uid: string): Promise<ArticleItem[]> {
  const { data, error } = await supabase.rpc("get_recommended_posts", {
    p_user_id: uid,
    p_limit: 5,
  });
  if (error || !Array.isArray(data) || data.length === 0) return [];

  const recs = data as RecPost[];

  const catIds = Array.from(
    new Set(recs.map((r) => r.category_id).filter((id): id is string => Boolean(id))),
  );
  const catMap = new Map<string, { name: string; slug: string }>();
  if (catIds.length) {
    const { data: cats } = await supabase
      .from("categories")
      .select("id, name, slug")
      .in("id", catIds);
    (cats ?? []).forEach((c: { id: string; name: string; slug: string }) =>
      catMap.set(c.id, { name: c.name, slug: c.slug }),
    );
  }

  const rows: ArticleItem[] = recs.map((r): ArticleItem => ({
    kind: "article",
    source: "supabase",
    id: r.id,
    created_at: r.published_at ?? r.created_at,
    author_id: r.author_id,
    author: null,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    cover_image_url: r.cover_image_url,
    cover_image_ai: !!r.cover_image_ai,
    is_private: r.is_private,
    category: r.category_id ? (catMap.get(r.category_id) ?? null) : null,
    comment_count: 0,
    reading_minutes: readingMinutes(r.content ?? ""),
  }));

  await attachCommentCounts(rows);
  return rows;
}

// Reaction ordering (per user): posts the signed-in user LIKED float to the
// top of the feed, posts they DISLIKED sink to the bottom. Nothing is ever
// removed — only the position changes. Anonymous visitors get the unchanged
// feed. RLS on post_reactions allows reading, so one small query is enough.
async function orderFeedByReactions(items: FeedItem[], uid: string | null): Promise<FeedItem[]> {
  if (!uid) return items;
  const ids = items.filter((i): i is ArticleItem => i.kind === "article").map((i) => i.id);
  if (!ids.length) return items;

  const { data } = await supabase
    .from("post_reactions")
    .select("post_id, value")
    .eq("user_id", uid)
    .in("post_id", ids);
  const reactMap = new Map(
    ((data ?? []) as Array<{ post_id: string; value: number }>).map((r) => [
      r.post_id,
      Number(r.value),
    ]),
  );
  if (reactMap.size === 0) return items;

  const rank = (i: FeedItem) => (i.kind === "article" ? (reactMap.get(i.id) ?? 0) : 0);
  return [
    ...items.filter((i) => rank(i) > 0),
    ...items.filter((i) => rank(i) === 0),
    ...items.filter((i) => rank(i) < 0),
  ];
}

export async function fetchFeed(
  tab: FeedTab,
  categoryId: string | null,
  before?: string | null,
): Promise<FeedItem[]> {
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id ?? null;

  let authorIds: string[] | null = null;
  if (tab === "following") {
    if (!uid) return [];
    const { data } = await supabase.from("follows").select("following_id").eq("follower_id", uid);
    authorIds = (data ?? []).map((r) => r.following_id);
  }

  if (tab === "articles") {
    const articles = await fetchArticles({ uid, categoryId, authorIds, before });
    await attachAuthors(articles);
    return orderFeedByReactions(sortDesc(articles), uid);
  }

  // "For You" blends embedding-based recommendations on top of the
  // chronological feed (signed-in users who liked/bookmarked something).
  const [notes, articles, recommended] = await Promise.all([
    fetchNotes({ uid, categoryId, authorIds, before }),
    fetchArticles({ uid, categoryId, authorIds, before }),
    // M11: recommendations only lead the first page — older pages are pure
    // chronological keyset pages (the old .slice(0, 40) made anything past
    // item #40 permanently unreachable).
    tab === "for-you" && uid && !categoryId && !before
      ? fetchRecommendedArticles(uid)
      : Promise.resolve([] as ArticleItem[]),
  ]);

  const recIds = new Set(recommended.map((r) => r.id));
  const merged: FeedItem[] = [
    ...recommended,
    ...notes,
    ...articles.filter((a) => !recIds.has(a.id)),
  ];
  await attachAuthors(merged);
  return orderFeedByReactions(recommended.length > 0 ? merged : sortDesc(merged), uid);
}

export async function fetchTrendingCategories() {
  const { data } = await supabase
    .from("notes")
    .select("category:categories(name, slug)")
    .not("category_id", "is", null)
    .eq("is_private", false)
    .limit(200);
  const counts = new Map<string, { name: string; slug: string; count: number }>();
  (data ?? []).forEach((r) => {
    const c = (r as { category: { name: string; slug: string } | null }).category;
    if (!c) return;
    const prev = counts.get(c.slug);
    counts.set(c.slug, { ...c, count: (prev?.count ?? 0) + 1 });
  });
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

export async function fetchFeaturedArticles() {
  const { data } = await supabase
    .from("posts")
    .select("id, slug, title, published_at, created_at")
    .eq("published", true)
    .eq("is_private", false)
    .order("published_at", { ascending: false })
    .limit(4);
  return data ?? [];
}

export async function fetchSuggestedPeople(uid: string | null) {
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, verified")
    .order("created_at", { ascending: false })
    .limit(6);
  return (data ?? []).filter((p) => p.id !== uid).slice(0, 4) as FeedAuthor[];
}
