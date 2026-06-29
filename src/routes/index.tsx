import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PostCard, type PostCardData } from "@/components/PostCard";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pixelabs.in — Read & write what matters" },
      { name: "description", content: "Discover essays, stories, and ideas from independent writers." },
      { property: "og:title", content: "Pixelabs.in — Read & write what matters" },
      { property: "og:description", content: "Discover essays, stories, and ideas from independent writers." },
      { property: "og:url", content: "https://www.pixelabs.in/" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          name: "Pixelabs.in",
          url: "https://www.pixelabs.in/",
          description: "A modern minimal blog — publish essays, discuss in the comments, and react to the work you love.",
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Pixelabs.in",
          url: "https://www.pixelabs.in/",
          logo: "https://www.pixelabs.in/favicon.svg",
        }),
      },
    ],
  }),
  component: Index,
});

interface Category { id: string; name: string; slug: string }

function Index() {
  const [posts, setPosts] = useState<PostCardData[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeCat, setActiveCat] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from("categories").select("id, name, slug").order("name").then(({ data }) => {
      setCategories(data ?? []);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const { data: userData } = await supabase.auth.getUser();
      const uid = userData.user?.id ?? null;
      let q = supabase
        .from("posts")
        .select(`id, slug, title, excerpt, cover_image_url, published_at, created_at, author_id, is_private,
                 category:categories(name, slug)`)
        .eq("published", true)
        .order("published_at", { ascending: false })
        .limit(30);
      if (uid) {
        q = q.or(`is_private.eq.false,author_id.eq.${uid}`);
      } else {
        q = q.eq("is_private", false);
      }
      if (activeCat) q = q.eq("category_id", activeCat);
      const { data, error } = await q;
      if (error) console.error("posts fetch error:", error);

      if (cancelled) return;
      const rows = (data ?? []) as unknown as (PostCardData & { author_id?: string })[];
      if (rows.length) {
        const authorIds = Array.from(new Set(rows.map((r) => r.author_id).filter(Boolean) as string[]));
        const postIds = rows.map((r) => r.id);
        const [{ data: profs }, { data: cc }] = await Promise.all([
          authorIds.length
            ? supabase.from("profiles").select("id, display_name, username, avatar_url").in("id", authorIds)
            : Promise.resolve({ data: [] as any[] }),
          supabase.from("comments").select("post_id").in("post_id", postIds),
        ]);
        const pmap = new Map((profs ?? []).map((p: any) => [p.id, p]));
        const counts = new Map<string, number>();
        (cc ?? []).forEach((r: any) => counts.set(r.post_id, (counts.get(r.post_id) ?? 0) + 1));
        rows.forEach((r) => {
          (r as any).author = r.author_id ? pmap.get(r.author_id) ?? null : null;
          r.comment_count = counts.get(r.id) ?? 0;
        });
      }
      setPosts(rows);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [activeCat]);

  return (
    <main className="mx-auto max-w-3xl px-5 pb-24">
      <section className="border-b border-border py-12 sm:py-16">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">A blog for builders & writers</p>
        <h1 className="mt-3 font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">
          Ideas worth your<br />undivided attention.
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-muted-foreground">
          Publish essays, discuss in the comments, and react to the work you love. No noise — just writing.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link to="/new" className="inline-flex items-center rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90">
            Start writing
          </Link>
          <a href="#feed" className="inline-flex items-center rounded-full border border-border px-4 py-2 text-sm font-medium transition-colors hover:bg-muted">
            Browse posts
          </a>
        </div>
      </section>

      <div id="feed" className="sticky top-[57px] z-20 -mx-5 flex gap-2 overflow-x-auto border-b border-border bg-background/85 px-5 py-3 backdrop-blur-md">
        <FilterChip active={activeCat === null} onClick={() => setActiveCat(null)}>All</FilterChip>
        {categories.map((c) => (
          <FilterChip key={c.id} active={activeCat === c.id} onClick={() => setActiveCat(c.id)}>
            {c.name}
          </FilterChip>
        ))}
      </div>

      <div className="pt-2">
        {loading && (
          <div className="py-16 text-center text-sm text-muted-foreground">Loading posts…</div>
        )}
        {!loading && posts.length === 0 && (
          <div className="py-16 text-center">
            <p className="text-sm text-muted-foreground">No posts yet in this category.</p>
            <Link to="/new" className="mt-3 inline-block text-sm font-medium text-primary underline underline-offset-4">
              Write the first one →
            </Link>
          </div>
        )}
        {posts.map((p) => <PostCard key={p.id} post={p} />)}
      </div>
    </main>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={
        "whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm transition-colors " +
        (active
          ? "border-foreground bg-foreground text-background"
          : "border-border bg-card text-foreground hover:bg-muted")
      }
    >
      {children}
    </button>
  );
}
