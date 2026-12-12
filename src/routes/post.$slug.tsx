import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { highlightCodeBlocks } from "@/lib/syntax-highlight";
import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import type { ReactNode } from "react";
import { isValidElement } from "react";
import type { Components } from "react-markdown";
import { format } from "date-fns";
import ReactMarkdown from "react-markdown";
import {
  articleRehypePlugins,
  articleRemarkPlugins,
  prepareArticleMarkdown,
} from "@/lib/markdown-math";

import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ReactionButtons } from "@/components/ReactionButtons";
import { PostImages } from "@/components/ImageLightbox";
import { ShareButton } from "@/components/ShareButton";
const Comments = lazy(() => import("@/components/Comments").then((m) => ({ default: m.Comments })));
const ReportDialog = lazy(() =>
  import("@/components/ReportDialog").then((m) => ({ default: m.ReportDialog })),
);
const PostOwnerActions = lazy(() =>
  import("@/components/PostOwnerActions").then((m) => ({ default: m.PostOwnerActions })),
);
import { Lock, Sparkles } from "lucide-react";
import { getPostMeta } from "@/lib/post-meta.functions";
import { fetchPostText } from "@/lib/content";
import { SourceBadge } from "@/components/SourceBadge";
import { CaptionedImage } from "@/components/CaptionedImage";
import { ReferencesList } from "@/components/ReferencesList";
import { Skeleton } from "@/components/ui/skeleton";
import { citationClassFor } from "@/lib/citations";
import { isEdgePostFresh, stripLeadingTitleAndIntro } from "@/lib/content-cleanup";
import { isEmbedMarker, parseVideoUrl } from "@/lib/video-embed";
import { VideoEmbed } from "@/components/VideoEmbed";
import { checkLinkSafety } from "@/lib/link-safety.functions";
import { CitationRef } from "@/components/CitationRef";
import { linkWarnings } from "@/lib/link-safety";
import { PostInsightsCard, type PostTagChip } from "@/components/PostInsightsCard";
import { RelatedPosts, type RelatedPostSummary } from "@/components/RelatedPosts";
import {
  buildArticleJsonLd,
  buildFaqJsonLd,
  clampSeoDescription,
  computeReadingMinutes,
  computeWordCount,
  type PostAiAnalysis,
} from "@/lib/clairic-post";

const SITE_URL = "https://web.pixelabs.in";

export const Route = createFileRoute("/post/$slug")({
  component: PostPage,
  loader: async ({ params }) => {
    try {
      return await getPostMeta({ data: { slug: params.slug } });
    } catch {
      return null;
    }
  },
  head: ({ params, loaderData }) => {
    const url = `${SITE_URL}/post/${params.slug}`;
    const title = loaderData?.title ? `${loaderData.title} - Pixelabs.in` : "Post - Pixelabs.in";
    const seoDescription =
      (loaderData as { seo_description?: string | null } | null)?.seo_description ?? null;
    const rawDesc =
      loaderData?.excerpt ||
      seoDescription ||
      "Read this post on Pixelabs.in - a modern minimal blog for builders and writers.";
    const description = clampSeoDescription(rawDesc, loaderData?.title ?? undefined);
    const image = loaderData?.cover_image_url ?? null;
    const aiMeta = (loaderData as { ai_metadata?: PostAiAnalysis | null } | null)?.ai_metadata;
    const seoKeywords =
      (loaderData as { seo_keywords?: string[] | null } | null)?.seo_keywords ??
      aiMeta?.seo?.keywords ??
      [];
    const tags = ((loaderData as { tags?: PostTagChip[] | null } | null)?.tags ?? []).map(
      (t) => t.name,
    );
    const keywords = Array.from(new Set([...seoKeywords, ...tags].filter(Boolean)));
    const faqs = Array.isArray(aiMeta?.seo?.faqs) ? aiMeta.seo.faqs : [];
    const updatedAt =
      (loaderData as { updated_at?: string | null } | null)?.updated_at ??
      loaderData?.published_at ??
      null;
    const authorUsername =
      (loaderData as { author?: { username?: string | null } | null } | null)?.author?.username ??
      null;
    const wordCount =
      typeof loaderData?.content === "string" ? computeWordCount(loaderData.content) : undefined;

    const articleJsonLd = buildArticleJsonLd({
      title: loaderData?.title ?? "Post",
      description,
      url,
      image,
      publishedAt: loaderData?.published_at ?? null,
      updatedAt,
      authorName: loaderData?.author_name ?? null,
      authorUsername,
      categoryName: loaderData?.category?.name ?? null,
      keywords,
      wordCount,
    });
    const faqJsonLd = buildFaqJsonLd(faqs);

    return {
      meta: [
        { title },
        // A private or unpublished post has no public page: keep the empty
        // shell out of the index entirely (it is the page a takedown leaves
        // behind, and Google otherwise reports it as a soft 404).
        ...(loaderData?.unavailable ? [{ name: "robots", content: "noindex, nofollow" }] : []),
        { name: "description", content: description },
        ...(keywords.length > 0 ? [{ name: "keywords", content: keywords.join(", ") }] : []),
        ...(loaderData?.author_name ? [{ name: "author", content: loaderData.author_name }] : []),
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:url", content: url },
        ...(loaderData?.published_at
          ? [{ property: "article:published_time", content: loaderData.published_at }]
          : []),
        ...(updatedAt ? [{ property: "article:modified_time", content: updatedAt }] : []),
        ...(loaderData?.category?.name
          ? [{ property: "article:section", content: loaderData.category.name }]
          : []),
        ...keywords.slice(0, 6).map((tag) => ({ property: "article:tag", content: tag })),
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        // Google Scholar / citation indexing
        { name: "citation_title", content: loaderData?.title ?? "Post" },
        ...(loaderData?.author_name
          ? [{ name: "citation_author", content: loaderData.author_name }]
          : []),
        ...(loaderData?.published_at
          ? [
              {
                name: "citation_publication_date",
                content: String(loaderData.published_at).slice(0, 10).replace(/-/g, "/"),
              },
            ]
          : []),
        { name: "citation_url", content: url },
        ...(image
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
      ],
      links: [
        { rel: "canonical", href: url },
        ...(image
          ? [
              {
                rel: "preload" as const,
                as: "image" as const,
                href: image,
                fetchpriority: "high" as const,
                ...(image.includes("images.unsplash.com")
                  ? {
                      imageSrcSet: `${image.replace(/([?&])w=\d+/, "")}${image.includes("?") ? "&" : "?"}w=400 400w, ${image.replace(/([?&])w=\d+/, "")}${image.includes("?") ? "&" : "?"}w=800 800w, ${image.replace(/([?&])w=\d+/, "")}${image.includes("?") ? "&" : "?"}w=1200 1200w`,
                      imageSizes: "(max-width: 768px) 100vw, 768px",
                    }
                  : {}),
              },
            ]
          : []),
        {
          rel: "alternate",
          type: "text/markdown",
          title: "Raw Markdown",
          href: `${SITE_URL}/api/v1/posts/${params.slug}?format=markdown`,
        },
        {
          rel: "service-desc",
          type: "application/vnd.oai.openapi+json",
          title: "OpenAPI Specification",
          href: `${SITE_URL}/api/v1/spec`,
        },
      ],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify(articleJsonLd),
        },
        ...(faqJsonLd
          ? [
              {
                type: "application/ld+json",
                children: JSON.stringify(faqJsonLd),
              },
            ]
          : []),
      ],
    };
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-5 py-24 text-center">
      <h1 className="font-display text-2xl font-semibold">Post not found</h1>
      <Link to="/" className="mt-4 inline-block text-sm text-primary underline underline-offset-4">
        Back home
      </Link>
    </div>
  ),
  errorComponent: ({ error }) => {
    if (typeof console !== "undefined") console.error("Post page error:", error);
    return (
      <div className="mx-auto max-w-3xl px-5 py-24 text-center text-sm text-muted-foreground">
        Something went wrong loading this post. Please try again.
      </div>
    );
  },
});

interface PostFull {
  id: string;
  title: string;
  excerpt: string | null;
  content: string;
  cover_image_url: string | null;
  cover_image_ai: boolean | null;
  published_at: string | null;
  created_at: string;
  updated_at?: string | null;
  author_id: string;
  is_private: boolean;
  moderation_locked: boolean | null;
  moderation_reason: string | null;
  ai_metadata?: PostAiAnalysis | null;
  seo_description?: string | null;
  seo_keywords?: string[] | null;
  tech_entities?: string[] | null;
  reading_minutes?: number | null;
  audience_level?: string | null;
  category: { name: string; slug: string } | null;
  author: {
    display_name: string | null;
    username: string | null;
    avatar_url: string | null;
    bio: string | null;
  } | null;
}

interface TocEntry {
  id: string;
  text: string;
  level: 2 | 3;
}

function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

function headingId(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .slice(0, 60) || "section"
  );
}

/** Pull h2/h3 headings from markdown OR raw-HTML article content. */
function extractHeadings(content: string): TocEntry[] {
  const out: TocEntry[] = [];
  let m: RegExpExecArray | null;
  const md = /^#{2,3}\s+(.+)$/gm;
  while ((m = md.exec(content)) !== null) {
    const text = m[1].trim();
    out.push({ text, level: m[0].startsWith("###") ? 3 : 2, id: headingId(text) });
  }
  const html = /<(h[23])[^>]*>([\s\S]*?)<\/\1>/gi;
  while ((m = html.exec(content)) !== null) {
    const text = m[2].replace(/<[^>]+>/g, "").trim();
    out.push({ text, level: m[1].toLowerCase() === "h3" ? 3 : 2, id: headingId(text) });
  }
  return out;
}

function ReadingProgress() {
  const [pct, setPct] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const el = document.documentElement;
      const max = el.scrollHeight - el.clientHeight;
      setPct(max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  return (
    <div className="fixed inset-x-0 top-0 z-50 h-0.5" aria-hidden>
      <div className="h-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

function TocNav({ entries }: { entries: TocEntry[] }) {
  return (
    <details className="mt-8 rounded-lg border border-border bg-card">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">
        Table of contents
      </summary>
      <nav className="px-4 pb-3 pt-1">
        <ul className="space-y-1.5 text-sm">
          {entries.map((h) => (
            <li key={h.id} className={h.level === 3 ? "pl-4" : ""}>
              <a
                href={`#${h.id}`}
                className="text-muted-foreground underline-offset-4 hover:text-foreground"
                onClick={(e) => {
                  e.preventDefault();
                  document
                    .getElementById(h.id)
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                  window.history.replaceState(null, "", `#${h.id}`);
                }}
              >
                {h.text}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </details>
  );
}

type PostLoaderData =
  | (PostFull & {
      unavailable?: boolean;
      data_source?: "d1" | "supabase" | null;
      author_name?: string | null;
      tags?: PostTagChip[];
      related_posts?: RelatedPostSummary[];
    })
  | null;

function PostPage() {
  const { slug } = Route.useParams();
  const loaderData = Route.useLoaderData() as PostLoaderData;
  return <PostPageInner key={slug} slug={slug} loaderData={loaderData} />;
}

function PostPageInner({ slug, loaderData }: { slug: string; loaderData: PostLoaderData }) {
  const ssrContent =
    loaderData && typeof loaderData.content === "string" ? loaderData.content : null;
  const ssrTitle = loaderData?.title ?? "Post";

  const initialPost = useMemo(() => {
    if (loaderData && !loaderData.unavailable && loaderData.id) {
      return loaderData as unknown as PostFull;
    }
    return null;
  }, [loaderData]);

  const [post, setPost] = useState<PostFull | null>(initialPost);
  const [loading, setLoading] = useState(() => !initialPost);
  const [missing, setMissing] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  // Set when Google Safe Browsing flags a link the reader tried to open.
  const [unsafeUrl, setUnsafeUrl] = useState<string | null>(null);
  const queryClient = useQueryClient();

  // Every external link in the article is checked before we let the reader
  // leave: a flagged link stops here with a warning instead of navigating.
  async function handleProseClick(event: React.MouseEvent<HTMLDivElement>) {
    const anchor = (event.target as HTMLElement).closest?.("a");
    if (!anchor) return;
    const href = anchor.getAttribute("href") ?? "";
    if (!href.startsWith("http")) return;
    // Links that manage their own card (citations, suspicious, video) skip this.
    if (anchor.closest(".citation-wrap") || anchor.classList.contains("video-embed")) return;
    event.preventDefault();
    try {
      const result = await queryClient.fetchQuery({
        queryKey: ["link-safety", href],
        queryFn: () => checkLinkSafety({ data: { url: href } }),
        staleTime: 6 * 60 * 60 * 1000,
      });
      if (result?.flagged) {
        setUnsafeUrl(href);
        return;
      }
    } catch {
      // never block navigation because a check failed
    }
    window.open(href, "_blank", "noopener,noreferrer");
  }
  // Which layer served this article: "d1" (Cloudflare edge cache) or
  // "supabase" (direct database read). Author-only debug aid.
  const initialDataSource = loaderData?.data_source ?? (initialPost ? "supabase" : null);
  const [dataSource, setDataSource] = useState<"d1" | "supabase" | null>(initialDataSource);
  const contentForStats = post?.content ?? "";
  const wordCount = useMemo(
    () => contentForStats.trim().split(/\s+/).filter(Boolean).length,
    [contentForStats],
  );
  const readMinutes = Math.max(1, Math.round(wordCount / 220));

  const preparedSsrContent = useMemo(
    () =>
      ssrContent
        ? stripLeadingTitleAndIntro(ssrContent, ssrTitle, loaderData?.excerpt ?? null)
        : "",
    [ssrContent, ssrTitle, loaderData?.excerpt],
  );
  const preparedPostContent = useMemo(
    () =>
      post?.content
        ? stripLeadingTitleAndIntro(post.content, post.title, post.excerpt ?? null)
        : "",
    [post?.content, post?.title, post?.excerpt],
  );

  const toc = useMemo(
    () => extractHeadings(preparedPostContent || preparedSsrContent),
    [preparedPostContent, preparedSsrContent],
  );

  const proseComponents: Components = {
    img: (props) => <CaptionedImage {...props} />,
    a: ({ node: _node, children, ...props }) => {
      const href = String(props.href ?? "");
      const label = (Array.isArray(children) ? children.join("") : String(children ?? "")).trim();
      // Citation markers always show the source card first. Ordinary links keep
      // normal behaviour — unless something looks off (masked text, shortener,
      // look-alike host), in which case the reader gets the same "look first" card.
      const className = String(props.className ?? "");
      if ((isEmbedMarker(href) || className.includes("video-embed")) && href) {
        const ref = parseVideoUrl(href);
        if (ref) return <VideoEmbed ref={ref} />;
      }
      const isCitation = Boolean(citationClassFor(children));
      if (href && (isCitation || linkWarnings(href, label).length > 0)) {
        return <CitationRef n={label} url={href} citation={isCitation} />;
      }
      return (
        <a
          {...props}
          target={href.startsWith("http") ? "_blank" : undefined}
          rel="noopener noreferrer"
        >
          {children}
        </a>
      );
    },
    h2: ({ node: _node, children, ...props }) => (
      <h2 id={headingId(textOf(children))} {...props}>
        {children}
      </h2>
    ),
    h3: ({ node: _node, children, ...props }) => (
      <h3 id={headingId(textOf(children))} {...props}>
        {children}
      </h3>
    ),
  };

  // Syntax-highlight code blocks wherever the article renders.
  // Using requestIdleCallback ensures code highlighting runs without blocking
  // the main thread during initial page load and hydration (big TBT win).
  const ssrProseRef = useRef<HTMLDivElement>(null);
  const proseRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const runHighlight = () => {
      if (ssrProseRef.current) highlightCodeBlocks(ssrProseRef.current);
      if (proseRef.current) highlightCodeBlocks(proseRef.current);
    };
    if (typeof window !== "undefined") {
      const win = window as typeof window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof win.requestIdleCallback === "function") {
        const id = win.requestIdleCallback(runHighlight, { timeout: 1500 });
        return () => win.cancelIdleCallback?.(id);
      } else {
        const id = setTimeout(runHighlight, 60);
        return () => clearTimeout(id);
      }
    }
  }, [post?.content, ssrContent]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setCurrentUserId(data.user?.id ?? null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (initialPost && initialDataSource !== "d1" && !initialPost.is_private) {
      fetchPostText(slug)
        .then((edge) => {
          if (cancelled || !edge || !isEdgePostFresh(edge.updated_at, initialPost.updated_at)) {
            return;
          }
          setPost((prev) =>
            prev
              ? {
                  ...prev,
                  title: edge.title,
                  excerpt: edge.excerpt,
                  content: edge.content,
                  cover_image_url: edge.cover_image_url,
                  cover_image_ai: !!edge.cover_image_ai,
                  published_at: edge.published_at,
                  updated_at: edge.updated_at ?? prev.updated_at,
                }
              : prev,
          );
          setDataSource("d1");
        })
        .catch(() => undefined);
    }
    if (!initialPost) {
      setLoading(true);
    }
    if (!initialPost) {
      (async () => {
        // Article text is read from the Cloudflare D1 edge cache first.
        // Private posts and any cache miss fall back to Supabase (RLS applies there).
        const edge = await fetchPostText(slug);
        let data: Record<string, unknown> | null = edge
          ? {
              id: edge.id,
              title: edge.title,
              excerpt: edge.excerpt,
              content: edge.content,
              cover_image_url: edge.cover_image_url,
              cover_image_ai: !!edge.cover_image_ai,
              published_at: edge.published_at,
              created_at: edge.created_at,
              author_id: edge.author_id,
              is_private: !!edge.is_private,
              category: edge.category_name
                ? { name: edge.category_name, slug: edge.category_slug }
                : null,
            }
          : null;
        if (!data) {
          let res = await supabase
            .from("posts")
            .select(
              `id, title, excerpt, content, cover_image_url, cover_image_ai, published_at, created_at, updated_at, author_id, is_private,
              moderation_locked, moderation_reason, ai_metadata, seo_description, seo_keywords, tech_entities, reading_minutes, audience_level,
              category:categories(name, slug)`,
            )
            .eq("slug", slug)
            .maybeSingle();
          if (
            res.error &&
            /column .* does not exist|could not find the .* column|schema cache/i.test(
              res.error.message,
            )
          ) {
            res = (await supabase
              .from("posts")
              .select(
                `id, title, excerpt, content, cover_image_url, cover_image_ai, published_at, created_at, author_id, is_private,
                moderation_locked, moderation_reason,
                category:categories(name, slug)`,
              )
              .eq("slug", slug)
              .maybeSingle()) as unknown as typeof res;
          }
          if (cancelled) return;
          if (res.error) console.error("post fetch error:", res.error);
          data = (res.data as Record<string, unknown> | null) ?? null;
        }
        if (!data) {
          setMissing(true);
          setLoading(false);
          return;
        }
        // The edge cache can hold a stale copy of a post that was made
        // private or unpublished after it was cached — never trust it
        // blindly. Verify visibility with Supabase (RLS decides who may
        // see the post) before rendering anything from the cache.
        if (edge) {
          const vis = await supabase
            .from("posts")
            .select("id, is_private, moderation_locked, moderation_reason")
            .eq("slug", slug)
            .maybeSingle();
          if (cancelled) return;
          if (vis.error || !vis.data) {
            setMissing(true);
            setLoading(false);
            return;
          }
          const visRow = vis.data as {
            is_private: boolean | null;
            moderation_locked: boolean | null;
            moderation_reason: string | null;
          };
          data.is_private = !!visRow.is_private;
          data.moderation_locked = !!visRow.moderation_locked;
          data.moderation_reason = visRow.moderation_reason;
        }
        // Private posts are for their author alone on the public page.
        // Admins retain full RLS access for the admin dashboard, but the
        // public article page never shows someone else's private post.
        if ((data as { is_private?: boolean | null }).is_private) {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user?.id !== (data as { author_id?: string }).author_id) {
            setMissing(true);
            setLoading(false);
            return;
          }
        }
        let author: PostFull["author"] = null;
        const authorId = (data as { author_id?: string }).author_id;
        if (authorId) {
          const { data: prof } = await supabase
            .from("profiles")
            .select("display_name, username, avatar_url, bio")
            .eq("id", authorId)
            .maybeSingle();
          author = prof ?? null;
        }
        setDataSource(edge ? "d1" : "supabase");
        setPost({ ...(data as unknown as PostFull), author });
        setLoading(false);
      })();
    }
    return () => {
      cancelled = true;
    };
  }, [slug, initialPost, initialDataSource]);

  const ssrAiMeta = (loaderData?.ai_metadata as PostAiAnalysis | null | undefined) ?? null;
  const tags = loaderData?.tags ?? [];
  const relatedPosts = loaderData?.related_posts ?? [];

  if (loading) {
    if (ssrContent) {
      const ssrDate = loaderData?.published_at ?? loaderData?.created_at ?? null;
      const ssrMinutes =
        loaderData?.reading_minutes ??
        ssrAiMeta?.summary?.reading_minutes ??
        computeReadingMinutes(ssrContent);
      const ssrTakeaways = ssrAiMeta?.summary?.key_takeaways ?? [];
      const ssrAudience = loaderData?.audience_level ?? ssrAiMeta?.summary?.audience_level ?? null;
      const ssrTechEntities =
        (loaderData?.tech_entities?.length ? loaderData.tech_entities : ssrAiMeta?.tech_entities) ??
        [];

      return (
        <>
          <article className="px-5 pb-24 pt-6 sm:px-6">
            <header className="mt-6">
              {loaderData?.category && (
                <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
                  {loaderData.category.name}
                </p>
              )}
              <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                {ssrTitle}
              </h1>
              {loaderData?.excerpt && (
                <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                  {loaderData.excerpt}
                </p>
              )}
              {(loaderData?.author_name || ssrDate) && (
                <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {loaderData?.author_name && (
                    <span className="font-medium text-foreground">{loaderData.author_name}</span>
                  )}
                  {ssrDate && (
                    <time dateTime={ssrDate}>{format(new Date(ssrDate), "MMM d, yyyy")}</time>
                  )}
                  <span>· {ssrMinutes} min read</span>
                </div>
              )}
            </header>
            {loaderData?.cover_image_url && (
              <div className="mt-8">
                <PostImages images={[loaderData.cover_image_url]} priority={true} />
              </div>
            )}
            <PostInsightsCard
              takeaways={ssrTakeaways}
              audienceLevel={ssrAudience}
              readingMinutes={ssrMinutes}
              techEntities={ssrTechEntities}
              tags={tags}
            />
            {toc.length >= 3 && <TocNav entries={toc} />}
            <div ref={ssrProseRef} className="prose-post mt-10" onClick={handleProseClick}>
              <ReactMarkdown
                remarkPlugins={articleRemarkPlugins}
                rehypePlugins={articleRehypePlugins}
                components={proseComponents}
              >
                {prepareArticleMarkdown(preparedSsrContent)}
              </ReactMarkdown>
            </div>
            <ReferencesList content={ssrContent} />
            <RelatedPosts
              posts={relatedPosts}
              currentPostId={loaderData?.id}
              currentSlug={slug}
              currentTitle={ssrTitle}
            />
          </article>
        </>
      );
    }
    return (
      <article aria-busy="true" aria-label="Loading article" className="px-5 pb-24 pt-6 sm:px-6">
        <Skeleton className="h-4 w-12 bg-muted" />
        <div className="mt-6 space-y-4">
          <Skeleton className="h-3.5 w-24 bg-muted" />
          <Skeleton className="h-9 w-4/5 bg-muted" />
          <Skeleton className="h-5 w-full bg-muted/80" />
          <div className="flex items-center gap-3 pt-2">
            <Skeleton className="h-9 w-9 rounded-full bg-muted" />
            <div className="space-y-1.5">
              <Skeleton className="h-3.5 w-28 bg-muted" />
              <Skeleton className="h-3 w-40 bg-muted/80" />
            </div>
          </div>
          <Skeleton className="mt-6 aspect-video w-full rounded-xl bg-muted/70" />
          <div className="space-y-2.5 pt-4">
            <Skeleton className="h-4 w-full bg-muted/80" />
            <Skeleton className="h-4 w-full bg-muted/80" />
            <Skeleton className="h-4 w-2/3 bg-muted/70" />
          </div>
        </div>
      </article>
    );
  }
  if (missing) throw notFound();
  if (!post) return null;

  const isOwner = currentUserId === post.author_id;
  const date = post.published_at ?? post.created_at;
  const authorName = post.author?.display_name ?? "Anonymous";
  const avatarLetter = post.author?.display_name?.charAt(0).toUpperCase() ?? "A";
  const aiMeta = (post.ai_metadata as PostAiAnalysis | null | undefined) ?? ssrAiMeta;
  const effectiveReadMinutes =
    post.reading_minutes ?? aiMeta?.summary?.reading_minutes ?? readMinutes;
  const takeaways = aiMeta?.summary?.key_takeaways ?? [];
  const audienceLevel = post.audience_level ?? aiMeta?.summary?.audience_level ?? null;
  const techEntities =
    (post.tech_entities?.length ? post.tech_entities : aiMeta?.tech_entities) ?? [];
  const handlePrivacyChange = (next: boolean) => {
    setPost((prev) => (prev ? { ...prev, is_private: next } : prev));
    // After re-publishing, the worker restores the D1 row; re-check where
    // the article is served from a moment later so the badge stays honest.
    if (!next) {
      setTimeout(async () => {
        try {
          const edge = await fetchPostText(slug);
          setDataSource(edge ? "d1" : "supabase");
        } catch {
          /* badge stays as-is */
        }
      }, 2500);
    }
  };

  return (
    <>
      <article className="px-5 pb-24 pt-6 sm:px-6">
        <ReadingProgress />
        <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">
          Back
        </Link>

        <header className="mt-6">
          <div className="flex items-center gap-2">
            {post.category && (
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
                {post.category.name}
              </p>
            )}
            {post.is_private && (
              <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                <Lock className="h-3 w-3" /> Private
              </span>
            )}
          </div>
          <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            {post.title}
          </h1>
          {post.excerpt && (
            <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{post.excerpt}</p>
          )}
          <div className="mt-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-muted font-medium">
                {avatarLetter}
              </div>
              <div>
                <div className="font-medium">{authorName}</div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span>
                    <time dateTime={date}>{format(new Date(date), "MMM d, yyyy")}</time> |{" "}
                    {effectiveReadMinutes} min read | {wordCount.toLocaleString()} words
                  </span>
                  <SourceBadge source={dataSource} authorId={post.author_id} />
                </div>
              </div>
            </div>
            <ShareButton title={post.title} />
          </div>
        </header>

        {post.cover_image_url && (
          <div className="mt-8">
            <PostImages images={[post.cover_image_url]} priority={true} />
            {post.cover_image_ai && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                AI-generated image (synthetic content)
              </p>
            )}
          </div>
        )}

        <PostInsightsCard
          takeaways={takeaways}
          audienceLevel={audienceLevel}
          readingMinutes={effectiveReadMinutes}
          techEntities={techEntities}
          tags={tags}
        />

        {toc.length >= 3 && <TocNav entries={toc} />}

        <div ref={proseRef} className="prose-post mt-10" onClick={handleProseClick}>
          <ReactMarkdown
            remarkPlugins={articleRemarkPlugins}
            rehypePlugins={articleRehypePlugins}
            components={proseComponents}
          >
            {prepareArticleMarkdown(preparedPostContent)}
          </ReactMarkdown>
        </div>

        <ReferencesList content={post.content} />

        <RelatedPosts
          posts={relatedPosts}
          currentPostId={post.id}
          currentSlug={slug}
          currentTitle={post.title}
        />

        <div className="mt-12 flex items-center justify-between border-y border-border py-4">
          <ReactionButtons target="post" id={post.id} />
          <div className="flex items-center gap-1">
            <Suspense fallback={null}>
              <ReportDialog targetType="post" targetId={post.id} targetLabel={post.title} />
            </Suspense>
            <ShareButton title={post.title} />
          </div>
        </div>

        {isOwner && (
          <div className="mt-6 rounded-lg border border-border bg-card p-4">
            <div className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Author tools
            </div>
            <Suspense fallback={null}>
              <PostOwnerActions
                postId={post.id}
                slug={slug}
                isPrivate={post.is_private}
                locked={!!post.moderation_locked}
                moderationReason={post.moderation_reason}
                onPrivacyChange={handlePrivacyChange}
              />
            </Suspense>
          </div>
        )}

        <Suspense fallback={null}>
          <Comments postId={post.id} />
        </Suspense>
      </article>

      {unsafeUrl && (
        <div className="unsafe-sheet" role="alertdialog" aria-label="Unsafe link warning">
          <div className="unsafe-sheet-title">Google Safe Browsing flagged this link</div>
          <div className="unsafe-sheet-url">{unsafeUrl}</div>
          <div className="unsafe-sheet-actions">
            <button
              type="button"
              className="unsafe-sheet-cancel"
              onClick={() => setUnsafeUrl(null)}
            >
              Don&apos;t open
            </button>
            <a
              className="unsafe-sheet-open"
              href={unsafeUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setUnsafeUrl(null)}
            >
              Open anyway
            </a>
          </div>
        </div>
      )}
    </>
  );
}
