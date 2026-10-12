import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/shell/AppShell";
import { FeedCard } from "@/components/FeedCard";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/useAuth";
import { readingMinutes, type FeedAuthor, type FeedItem } from "@/lib/feed";
import type { Database } from "@/integrations/supabase/types";

type BookmarkNoteRow = Pick<
  Database["public"]["Tables"]["notes"]["Row"],
  "id" | "body" | "image_urls" | "created_at" | "author_id" | "is_private"
> & { category: { name: string; slug: string } | null };
type BookmarkPostRow = Pick<
  Database["public"]["Tables"]["posts"]["Row"],
  | "id"
  | "slug"
  | "title"
  | "excerpt"
  | "content"
  | "cover_image_url"
  | "published_at"
  | "created_at"
  | "author_id"
  | "is_private"
> & { category: { name: string; slug: string } | null };

export const Route = createFileRoute("/bookmarks")({
  head: () => ({
    meta: [
      { title: "Bookmarks — Pixelabs.in" },
      { name: "description", content: "Everything you saved on Pixelabs.in, in one private list." },
      { property: "og:title", content: "Bookmarks — Pixelabs.in" },
      { property: "og:description", content: "Your saved posts and articles." },
      { property: "og:type", content: "website" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: BookmarksPage,
});

async function fetchBookmarks(uid: string): Promise<FeedItem[]> {
  const { data: rows } = await supabase
    .from("bookmarks")
    .select("note_id, post_id, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(50);

  const noteIds = (rows ?? []).map((r) => r.note_id).filter(Boolean) as string[];
  const postIds = (rows ?? []).map((r) => r.post_id).filter(Boolean) as string[];

  const [notesRes, postsRes] = await Promise.all([
    noteIds.length
      ? supabase
          .from("notes")
          .select(
            "id, body, image_urls, created_at, author_id, is_private, category:categories(name, slug)",
          )
          .in("id", noteIds)
      : Promise.resolve({ data: [] as unknown[] }),
    postIds.length
      ? supabase
          .from("posts")
          .select(
            "id, slug, title, excerpt, content, cover_image_url, published_at, created_at, author_id, is_private, category:categories(name, slug)",
          )
          .in("id", postIds)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  const items: FeedItem[] = [
    ...((notesRes.data ?? []) as unknown as BookmarkNoteRow[]).map((r): FeedItem => ({
      kind: "note",
      id: r.id,
      created_at: r.created_at,
      author_id: r.author_id,
      author: null,
      body: r.body,
      image_urls: r.image_urls ?? [],
      is_private: r.is_private,
      category: r.category ?? null,
      like_count: 0,
      reply_count: 0,
      repost_count: 0,
    })),
    ...((postsRes.data ?? []) as unknown as BookmarkPostRow[])
      .filter((r) => r.published_at ?? r.created_at)
      .map((r): FeedItem => ({
        kind: "article",
        id: r.id,
        created_at: r.published_at ?? r.created_at!,
        author_id: r.author_id,
        author: null,
        slug: r.slug,
        title: r.title,
        excerpt: r.excerpt,
        cover_image_url: r.cover_image_url,
        is_private: r.is_private,
        category: r.category ?? null,
        comment_count: 0,
        reading_minutes: readingMinutes(r.content ?? ""),
      })),
  ];

  const authorIds = Array.from(new Set(items.map((i) => i.author_id)));
  if (authorIds.length) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, display_name, username, avatar_url")
      .in("id", authorIds);
    const map = new Map((profs ?? []).map((p) => [p.id, p as FeedAuthor]));
    items.forEach((i) => (i.author = map.get(i.author_id) ?? null));
  }

  return items.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

function BookmarksPage() {
  const { user, loading } = useAuth();
  const bookmarks = useQuery({
    queryKey: ["bookmarks", user?.id],
    queryFn: () => fetchBookmarks(user!.id),
    enabled: !!user,
  });

  if (!loading && !user) {
    return (
      <AppShell>
        <div className="rounded-2xl border border-border bg-card p-8 text-center">
          <p className="text-sm text-muted-foreground">Sign in to see your bookmarks.</p>
          <Button asChild className="mt-3 rounded-xl">
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <h1 className="mb-4 font-display text-2xl font-semibold tracking-tight">Bookmarks</h1>
      <div className="space-y-3">
        {bookmarks.isPending &&
          [0, 1].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        {bookmarks.data?.length === 0 && (
          <p className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
            Nothing saved yet. Tap the bookmark icon on any post.
          </p>
        )}
        {bookmarks.data?.map((item) => (
          <FeedCard key={`${item.kind}-${item.id}`} item={item} />
        ))}
      </div>
    </AppShell>
  );
}
