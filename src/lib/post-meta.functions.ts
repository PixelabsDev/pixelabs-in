import { createServerFn } from "@tanstack/react-start";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { computeReadingMinutes, type PostAiAnalysis } from "@/lib/clairic-post";
import { filterUniqueRelatedPosts, isEdgePostFresh } from "@/lib/content-cleanup";
import type { RelatedPostSummary } from "@/components/RelatedPosts";
import type { PostTagChip } from "@/components/PostInsightsCard";

const DEFAULT_CONTENT_URL = "https://content.pixelabs.in";
const FALLBACK_WORKERS_DEV_URL = "https://pixelabs-content.akhileshsingh65804.workers.dev";
const EDGE_TIMEOUT_MS = 2500;

const META_CORE_SELECT =
  "id, slug, published_at, created_at, updated_at, author_id, category_id, is_private, moderation_locked, moderation_reason, category:categories(name, slug)";

const META_FULL_SELECT = `${META_CORE_SELECT}, ai_metadata, seo_description, seo_keywords, tech_entities, reading_minutes, audience_level`;

interface EdgePostRow {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  cover_image_ai: 0 | 1 | boolean;
  author_id: string | null;
  category_id: string | null;
  category_name: string | null;
  category_slug: string | null;
  is_private: 0 | 1 | boolean;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

async function fetchEdgePostServer(slug: string): Promise<EdgePostRow | null> {
  const primary = String(
    process.env.CONTENT_API_URL ||
      process.env.VITE_CONTENT_URL ||
      import.meta.env.VITE_CONTENT_URL ||
      DEFAULT_CONTENT_URL,
  ).replace(/\/+$/, "");

  const origins =
    primary === FALLBACK_WORKERS_DEV_URL ? [primary] : [primary, FALLBACK_WORKERS_DEV_URL];

  for (const origin of origins) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EDGE_TIMEOUT_MS);
    try {
      const res = await fetch(`${origin}/posts/${encodeURIComponent(slug)}`, {
        cache: "no-store",
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (res.status === 404) {
        return null;
      }
      if (!res.ok) {
        continue;
      }
      const row = (await res.json().catch(() => null)) as EdgePostRow | null;
      if (row && typeof row.slug === "string" && typeof row.content === "string") {
        return row;
      }
    } catch {
      /* try secondary worker origin or Supabase fallback */
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchRelatedAndTags(
  supabase: SupabaseClient<Database>,
  postId: string,
  postSlug: string,
  postTitle: string,
  categoryId: string | null,
): Promise<{ tags: PostTagChip[]; relatedPosts: RelatedPostSummary[] }> {
  let tags: PostTagChip[] = [];
  let tagIds: string[] = [];

  try {
    const { data: postTagRows } = await supabase
      .from("post_tags")
      .select("tag_id, tag:tags(id, name, slug)")
      .eq("post_id", postId);

    for (const row of postTagRows ?? []) {
      const tagObj = (row as { tag?: { id?: string; name?: string; slug?: string } | null }).tag;
      if (tagObj?.slug && tagObj?.name) {
        tags.push({ id: tagObj.id, name: tagObj.name, slug: tagObj.slug });
      }
      if (row.tag_id) tagIds.push(row.tag_id);
    }
  } catch {
    tags = [];
    tagIds = [];
  }

  const candidateIds: string[] = [];
  const seen = new Set<string>([postId]);

  if (tagIds.length > 0) {
    try {
      const { data: sharedRows } = await supabase
        .from("post_tags")
        .select("post_id")
        .in("tag_id", tagIds)
        .neq("post_id", postId)
        .limit(40);

      const scoreMap = new Map<string, number>();
      for (const r of sharedRows ?? []) {
        if (!r.post_id || seen.has(r.post_id)) continue;
        scoreMap.set(r.post_id, (scoreMap.get(r.post_id) ?? 0) + 1);
      }

      const ranked = Array.from(scoreMap.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id);

      for (const id of ranked) {
        if (candidateIds.length >= 9) break;
        seen.add(id);
        candidateIds.push(id);
      }
    } catch {
      /* ignore tag match failure */
    }
  }

  const relatedRows: Array<{
    id: string;
    slug: string;
    title: string;
    excerpt: string | null;
    content: string;
    published_at: string | null;
    created_at: string;
    author_id: string;
    category: { name: string; slug: string } | null;
  }> = [];

  const currentRef = { id: postId, slug: postSlug, title: postTitle };
  const addCandidates = (rows: Array<Record<string, unknown>> | null | undefined) => {
    const merged = filterUniqueRelatedPosts(
      [...relatedRows, ...((rows ?? []) as unknown as (typeof relatedRows)[number][])],
      currentRef,
      3,
    );
    relatedRows.length = 0;
    relatedRows.push(...merged);
  };

  if (candidateIds.length > 0) {
    const { data: taggedPosts } = await supabase
      .from("posts")
      .select(
        "id, slug, title, excerpt, content, published_at, created_at, author_id, category:categories(name, slug)",
      )
      .in("id", candidateIds)
      .neq("id", postId)
      .neq("slug", postSlug)
      .eq("published", true)
      .eq("is_private", false)
      .or("moderation_locked.is.null,moderation_locked.eq.false")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(6);

    addCandidates(taggedPosts as unknown as Array<Record<string, unknown>>);
  }

  if (relatedRows.length < 3 && categoryId) {
    const { data: catPosts } = await supabase
      .from("posts")
      .select(
        "id, slug, title, excerpt, content, published_at, created_at, author_id, category:categories(name, slug)",
      )
      .eq("category_id", categoryId)
      .eq("published", true)
      .eq("is_private", false)
      .or("moderation_locked.is.null,moderation_locked.eq.false")
      .neq("id", postId)
      .neq("slug", postSlug)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(9);

    addCandidates(catPosts as unknown as Array<Record<string, unknown>>);
  }

  if (relatedRows.length < 3) {
    const { data: recentPosts } = await supabase
      .from("posts")
      .select(
        "id, slug, title, excerpt, content, published_at, created_at, author_id, category:categories(name, slug)",
      )
      .eq("published", true)
      .eq("is_private", false)
      .or("moderation_locked.is.null,moderation_locked.eq.false")
      .neq("id", postId)
      .neq("slug", postSlug)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(9);

    addCandidates(recentPosts as unknown as Array<Record<string, unknown>>);
  }

  const authorIds = Array.from(new Set(relatedRows.map((r) => r.author_id).filter(Boolean)));
  const authorMap = new Map<string, string>();
  if (authorIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .in("id", authorIds);
    for (const p of profiles ?? []) {
      if (p.display_name) authorMap.set(p.id, p.display_name);
    }
  }

  const relatedPosts: RelatedPostSummary[] = relatedRows.slice(0, 3).map((r) => ({
    id: r.id,
    slug: r.slug,
    title: r.title,
    excerpt: r.excerpt,
    published_at: r.published_at,
    created_at: r.created_at,
    reading_minutes: computeReadingMinutes(r.content ?? ""),
    category_name: r.category?.name ?? null,
    author_name: authorMap.get(r.author_id) ?? null,
  }));

  return { tags, relatedPosts };
}

export const getPostMeta = createServerFn({ method: "GET" })
  .validator((d) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const supabaseKey =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !supabaseKey) {
        console.warn("getPostMeta: missing env vars, returning null for SSR fallback");
        return null;
      }
      const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
        },
      });

      const metaPromise = supabase
        .from("posts")
        .select(META_FULL_SELECT)
        .eq("slug", data.slug)
        .eq("published", true)
        .eq("is_private", false)
        .maybeSingle();

      const edgePromise = fetchEdgePostServer(data.slug);
      const [initialMetaRes, edgePost] = await Promise.all([metaPromise, edgePromise]);
      let metaRes = initialMetaRes;

      if (
        metaRes.error &&
        /column .* does not exist|could not find the .* column|schema cache/i.test(
          metaRes.error.message,
        )
      ) {
        metaRes = (await supabase
          .from("posts")
          .select(META_CORE_SELECT)
          .eq("slug", data.slug)
          .eq("published", true)
          .eq("is_private", false)
          .maybeSingle()) as unknown as typeof metaRes;
      }

      const { data: meta, error } = metaRes;
      if (error) {
        console.warn("getPostMeta: query error", error.message);
        return null;
      }
      if (!meta) {
        // Nothing publicly available for this slug. Use the service role to
        // tell "no such post" apart from "exists, but private or unpublished"
        // — a takedown must not leave an empty, indexable page behind (Google
        // reports those as soft 404s).
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: hidden } = await supabaseAdmin
            .from("posts")
            .select("id")
            .eq("slug", data.slug)
            .maybeSingle();
          if (hidden) {
            return {
              unavailable: true as const,
              data_source: null as "d1" | "supabase" | null,
              id: null,
              slug: null,
              title: null,
              excerpt: null,
              content: null,
              cover_image_url: null,
              cover_image_ai: null,
              published_at: null,
              created_at: null,
              updated_at: null,
              is_private: true,
              moderation_locked: null,
              moderation_reason: null,
              category: null,
              author_id: null,
              author_name: null,
              author: null,
              ai_metadata: null as PostAiAnalysis | null,
              seo_description: null as string | null,
              seo_keywords: [] as string[],
              tech_entities: [] as string[],
              reading_minutes: null as number | null,
              audience_level: null as string | null,
              tags: [] as PostTagChip[],
              related_posts: [] as RelatedPostSummary[],
            };
          }
        } catch {
          // fall through and treat it as missing
        }
        return null;
      }

      const canUseEdge =
        Boolean(edgePost && edgePost.slug === data.slug && typeof edgePost.content === "string") &&
        !meta.is_private &&
        !meta.moderation_locked &&
        isEdgePostFresh(edgePost?.updated_at, meta.updated_at);

      let postTitle = edgePost?.title ?? "";
      let postExcerpt = edgePost?.excerpt ?? null;
      let postContent = edgePost?.content ?? "";
      let postCover = edgePost?.cover_image_url ?? null;
      let postCoverAi = Boolean(edgePost?.cover_image_ai);
      let postPublishedAt = edgePost?.published_at ?? meta.published_at;
      let postCreatedAt = edgePost?.created_at ?? meta.created_at;
      let postUpdatedAt = edgePost?.updated_at ?? meta.updated_at;
      let dataSource: "d1" | "supabase" = "d1";

      if (!canUseEdge) {
        const { data: bodyRow, error: bodyErr } = await supabase
          .from("posts")
          .select("title, excerpt, content, cover_image_url, cover_image_ai")
          .eq("id", meta.id)
          .maybeSingle();

        if (bodyErr || !bodyRow) {
          console.warn("getPostMeta: fallback body fetch error", bodyErr?.message);
          return null;
        }
        postTitle = bodyRow.title;
        postExcerpt = bodyRow.excerpt;
        postContent = bodyRow.content;
        postCover = bodyRow.cover_image_url;
        postCoverAi = Boolean(bodyRow.cover_image_ai);
        postPublishedAt = meta.published_at;
        postCreatedAt = meta.created_at;
        postUpdatedAt = meta.updated_at;
        dataSource = "supabase";
      }

      // Author name and profile for citation_author, metadata and immediate SSR rendering.
      let author: {
        display_name: string | null;
        username: string | null;
        avatar_url: string | null;
        bio: string | null;
      } | null = null;
      const authorPromise = meta.author_id
        ? supabase
            .from("profiles")
            .select("display_name, username, avatar_url, bio")
            .eq("id", meta.author_id)
            .maybeSingle()
        : Promise.resolve({ data: null });

      const [{ data: profile }, { tags, relatedPosts }] = await Promise.all([
        authorPromise,
        fetchRelatedAndTags(
          supabase,
          meta.id,
          meta.slug ?? data.slug,
          postTitle,
          meta.category_id ?? null,
        ),
      ]);
      author = profile ?? null;

      return {
        ...meta,
        title: postTitle,
        excerpt: postExcerpt,
        content: postContent,
        cover_image_url: postCover,
        cover_image_ai: postCoverAi,
        published_at: postPublishedAt,
        created_at: postCreatedAt,
        updated_at: postUpdatedAt,
        data_source: dataSource,
        author,
        author_name: author?.display_name ?? null,
        unavailable: false as const,
        tags,
        related_posts: relatedPosts,
      };
    } catch (err) {
      console.warn("getPostMeta: caught error, returning null", err);
      return null;
    }
  });
