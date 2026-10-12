import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { ArticleItem, FeedAuthor, FeedItem, NoteItem } from "@/lib/feed";
import { readingMinutes } from "@/lib/feed";
import { pgLikePattern } from "@/lib/pg-filter";

export interface PublicProfile extends FeedAuthor {
  verified?: boolean;
  bio: string | null;
  created_at: string;
}

export async function fetchProfileByUsername(username: string): Promise<PublicProfile | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, bio, created_at, verified")
    .eq("username", username)
    .maybeSingle();
  return (data as PublicProfile) ?? null;
}

export async function fetchFollowCounts(userId: string) {
  const [followers, following] = await Promise.all([
    supabase
      .from("follows")
      .select("follower_id", { count: "exact", head: true })
      .eq("following_id", userId),
    supabase
      .from("follows")
      .select("following_id", { count: "exact", head: true })
      .eq("follower_id", userId),
  ]);
  return { followers: followers.count ?? 0, following: following.count ?? 0 };
}

async function profilesByIds(ids: string[]): Promise<FeedAuthor[]> {
  if (!ids.length) return [];
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, verified")
    .in("id", ids);
  return (data ?? []) as FeedAuthor[];
}

export async function fetchFollowList(userId: string, kind: "followers" | "following") {
  const column = kind === "followers" ? "following_id" : "follower_id";
  const pick = kind === "followers" ? "follower_id" : "following_id";
  const { data } = await supabase
    .from("follows")
    .select("follower_id, following_id, created_at")
    .eq(column, userId)
    .order("created_at", { ascending: false })
    .limit(50);
  const ids = (data ?? []).map((r) => (r as Record<string, string>)[pick]);
  return profilesByIds(ids);
}

async function decorateNotes(rows: NoteItem[]) {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return rows;
  const [likes, reposts, replies] = await Promise.all([
    supabase.from("note_likes").select("note_id").in("note_id", ids),
    supabase.from("reposts").select("note_id").in("note_id", ids),
    supabase.from("notes").select("parent_id").in("parent_id", ids),
  ]);
  const tally = (list: { [k: string]: string | null }[], key: string) => {
    const map = new Map<string, number>();
    list.forEach((r) => {
      const v = r[key];
      if (v) map.set(v, (map.get(v) ?? 0) + 1);
    });
    return map;
  };
  const l = tally(likes.data ?? [], "note_id");
  const rp = tally(reposts.data ?? [], "note_id");
  const rc = tally(replies.data ?? [], "parent_id");
  rows.forEach((r) => {
    r.like_count = l.get(r.id) ?? 0;
    r.repost_count = rp.get(r.id) ?? 0;
    r.reply_count = rc.get(r.id) ?? 0;
  });
  return rows;
}

type ProfileNoteRow = Pick<
  Database["public"]["Tables"]["notes"]["Row"],
  "id" | "created_at" | "author_id" | "body" | "image_urls" | "is_private"
> & { category?: { name: string; slug: string } | null };

function mapNote(r: ProfileNoteRow, author: FeedAuthor | null): NoteItem {
  return {
    kind: "note",
    id: r.id,
    created_at: r.created_at,
    author_id: r.author_id,
    author,
    body: r.body,
    image_urls: r.image_urls ?? [],
    is_private: r.is_private,
    category: r.category ?? null,
    like_count: 0,
    reply_count: 0,
    repost_count: 0,
  };
}

export async function fetchUserNotes(
  userId: string,
  viewerId: string | null,
  mode: "posts" | "replies",
): Promise<FeedItem[]> {
  let q = supabase
    .from("notes")
    .select(
      "id, body, image_urls, created_at, author_id, is_private, parent_id, category:categories(name, slug)",
    )
    .eq("author_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  q = mode === "replies" ? q.not("parent_id", "is", null) : q.is("parent_id", null);
  if (viewerId !== userId) q = q.eq("is_private", false);

  const { data } = await q;
  const author = (await profilesByIds([userId]))[0] ?? null;
  const rows = (data ?? []).map((r) => mapNote(r, author));
  return decorateNotes(rows);
}

export async function fetchUserArticles(
  userId: string,
  viewerId: string | null,
): Promise<FeedItem[]> {
  let q = supabase
    .from("posts")
    .select(
      "id, slug, title, excerpt, content, cover_image_url, published_at, created_at, author_id, is_private, category:categories(name, slug)",
    )
    .eq("author_id", userId)
    .eq("published", true)
    .order("published_at", { ascending: false })
    .limit(30);
  if (viewerId !== userId) q = q.eq("is_private", false);

  const { data } = await q;
  const author = (await profilesByIds([userId]))[0] ?? null;
  const rows = (data ?? []).map((r): ArticleItem => ({
    kind: "article",
    id: r.id,
    created_at: r.published_at ?? r.created_at,
    author_id: r.author_id,
    author,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    cover_image_url: r.cover_image_url,
    is_private: r.is_private,
    category: (r as { category: { name: string; slug: string } | null }).category ?? null,
    comment_count: 0,
    reading_minutes: readingMinutes(r.content ?? ""),
  }));

  const ids = rows.map((r) => r.id);
  if (ids.length) {
    const { data: cc } = await supabase.from("comments").select("post_id").in("post_id", ids);
    const counts = new Map<string, number>();
    (cc ?? []).forEach((r) => counts.set(r.post_id, (counts.get(r.post_id) ?? 0) + 1));
    rows.forEach((r) => (r.comment_count = counts.get(r.id) ?? 0));
  }
  return rows;
}

export interface SearchResults {
  people: FeedAuthor[];
  items: FeedItem[];
}

export async function searchEverything(
  term: string,
  viewerId: string | null,
): Promise<SearchResults> {
  const q = term.trim();
  if (!q) return { people: [], items: [] };
  const like = `%${q}%`;
  const safeLike = pgLikePattern(q);

  const [people, notes, posts] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url, verified")
      .or(`display_name.ilike.${safeLike},username.ilike.${safeLike}`)
      .limit(8),
    supabase
      .from("notes")
      .select(
        "id, body, image_urls, created_at, author_id, is_private, category:categories(name, slug)",
      )
      .eq("is_private", false)
      .is("parent_id", null)
      .ilike("body", like)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("posts")
      .select(
        "id, slug, title, excerpt, content, cover_image_url, published_at, created_at, author_id, is_private, category:categories(name, slug)",
      )
      .eq("published", true)
      .eq("is_private", false)
      .or(`title.ilike.${safeLike},excerpt.ilike.${safeLike}`)
      .order("published_at", { ascending: false })
      .limit(20),
  ]);

  const noteRows = (notes.data ?? []).map((r) => mapNote(r, null));
  const articleRows = (posts.data ?? []).map((r): ArticleItem => ({
    kind: "article",
    id: r.id,
    created_at: r.published_at ?? r.created_at,
    author_id: r.author_id,
    author: null,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    cover_image_url: r.cover_image_url,
    is_private: r.is_private,
    category: (r as { category: { name: string; slug: string } | null }).category ?? null,
    comment_count: 0,
    reading_minutes: readingMinutes(r.content ?? ""),
  }));

  const items: FeedItem[] = [...noteRows, ...articleRows];
  const authors = await profilesByIds(Array.from(new Set(items.map((i) => i.author_id))));
  const map = new Map(authors.map((a) => [a.id, a]));
  items.forEach((i) => (i.author = map.get(i.author_id) ?? null));
  await decorateNotes(noteRows);

  void viewerId;
  return {
    people: (people.data ?? []) as FeedAuthor[],
    items: items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Look up people by @handle, display name, or raw user ID. */
export async function findPeople(term: string): Promise<FeedAuthor[]> {
  const raw = term.trim().replace(/^@/, "");
  if (!raw) return [];

  if (UUID_RE.test(raw)) {
    const { data } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url, verified")
      .eq("id", raw)
      .limit(1);
    return (data ?? []) as FeedAuthor[];
  }

  const like = pgLikePattern(raw);
  const { data } = await supabase
    .from("profiles")
    .select("id, display_name, username, avatar_url, verified")
    .or(`username.ilike.${like},display_name.ilike.${like}`)
    .limit(20);

  const rows = (data ?? []) as FeedAuthor[];
  const lower = raw.toLowerCase();
  return rows.sort((a, b) => {
    const score = (p: FeedAuthor) =>
      p.username?.toLowerCase() === lower ? 0 : p.username?.toLowerCase().startsWith(lower) ? 1 : 2;
    return score(a) - score(b);
  });
}
