import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { markdownSchema } from "@/lib/markdown-sanitize";

import { supabase } from "@/integrations/supabase/client";
import { ReactionButtons } from "@/components/ReactionButtons";
import { PostImages } from "@/components/ImageLightbox";
import { ShareButton } from "@/components/ShareButton";
import { Comments } from "@/components/Comments";
import { ReportDialog } from "@/components/ReportDialog";
import { PostOwnerActions } from "@/components/PostOwnerActions";
import { Lock } from "lucide-react";
import { getPostMeta } from "@/lib/post-meta.functions";
import { AppShell } from "@/components/shell/AppShell";
import { SafeSection } from "@/components/SafeSection";

const SITE_URL = "https://www.pixelabs.in";

export const Route = createFileRoute("/post/$slug")({
  component: PostPage,
  loader: async ({ params }) => {
    const post = await getPostMeta({ data: { slug: params.slug } });
    // A missing/unpublished post must resolve to a real 404, not a 200 shell
    // that reads as "Loading..." forever — otherwise Google flags it as a
    // soft 404 even for genuinely missing pages.
    if (!post) throw notFound();
    return post;
  },
  head: ({ params, loaderData }) => {
    const url = `${SITE_URL}/post/${params.slug}`;
    const title = loaderData?.title ? `${loaderData.title} - Pixelabs.in` : "Post - Pixelabs.in";
    const rawDesc = loaderData?.excerpt ?? "Read this post on Pixelabs.in - a modern minimal blog for builders and writers.";
    const description = rawDesc.length > 160 ? `${rawDesc.slice(0, 157)}...` : rawDesc;
    const image = loaderData?.cover_image_url ?? null;
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:url", content: url },
        { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        ...(image
          ? [
              { property: "og:image", content: image },
              { name: "twitter:image", content: image },
            ]
          : []),
      ],
      links: [{ rel: "canonical", href: url }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Article",
            headline: loaderData?.title ?? "Post",
            description,
            url,
            ...(image ? { image } : {}),
            ...(loaderData?.published_at ? { datePublished: loaderData.published_at } : {}),
            publisher: {
              "@type": "Organization",
              name: "Pixelabs.in",
              logo: { "@type": "ImageObject", url: "https://www.pixelabs.in/favicon.svg" },
            },
            mainEntityOfPage: { "@type": "WebPage", "@id": url },
          }),
        },
      ],
    };
  },
  notFoundComponent: () => (
    <div className="mx-auto max-w-3xl px-5 py-24 text-center">
      <h1 className="font-display text-2xl font-semibold">Post not found</h1>
      <Link to="/" className="mt-4 inline-block text-sm text-primary underline underline-offset-4">Back home</Link>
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
  published_at: string | null;
  created_at: string;
  author_id: string;
  is_private: boolean;
  category: { name: string; slug: string } | null;
  author: { display_name: string | null; username: string | null; avatar_url: string | null; bio: string | null } | null;
}

function PostPage() {
  const { slug } = Route.useParams();
  const loaderData = Route.useLoaderData() as {
    title?: string;
    excerpt?: string | null;
    content?: string;
    cover_image_url?: string | null;
    published_at?: string | null;
    is_private?: boolean;
  } | null;

  const ssrContent = loaderData && typeof loaderData.content === "string" ? loaderData.content : null;
  const ssrTitle = loaderData?.title ?? "Post";

  const [post, setPost] = useState<PostFull | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const contentForStats = post?.content ?? "";
  const wordCount = useMemo(
    () => contentForStats.trim().split(/\s+/).filter(Boolean).length,
    [contentForStats],
  );
  const readMinutes = Math.max(1, Math.round(wordCount / 220));

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setCurrentUserId(data.user?.id ?? null));
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const { data, error } = await supabase
        .from("posts")
        .select(`id, title, excerpt, content, cover_image_url, published_at, created_at, author_id, is_private,
            category:categories(name, slug)`)
        .eq("slug", slug)
        .maybeSingle();
      if (cancelled) return;
      if (error) console.error("post fetch error:", error);
      if (!data) { setMissing(true); setLoading(false); return; }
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
      setPost({ ...(data as any), author });
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [slug]);

  if (loading) {
    if (ssrContent) {
      return (
        <AppShell>
          <article className="pb-24 pt-6">
            <header className="mt-6">
              <h1 className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
                {ssrTitle}
              </h1>
              {loaderData?.excerpt && (
                <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{loaderData.excerpt}</p>
              )}
            </header>
            <div className="prose-post mt-10">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                rehypePlugins={[[rehypeRaw, { allowDangerousHtml: false }], [rehypeSanitize, markdownSchema]]}
                components={{
                  img: ({ node, ...props }) => (
                    <img {...props} loading="lazy" alt={props.alt ?? ""} />
                  ),
                  a: ({ node, ...props }) => (
                    <a {...props} target={props.href?.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" />
                  ),
                }}
              >
                {ssrContent}
              </ReactMarkdown>
            </div>
          </article>
        </AppShell>
      );
    }
    return (
      <AppShell>
        <div className="py-24 text-center text-sm text-muted-foreground">Loading...</div>
      </AppShell>
    );
  }
  if (missing) throw notFound();
  if (!post) return null;

  const isOwner = currentUserId === post.author_id;
  const date = post.published_at ?? post.created_at;
  const authorName = post.author?.display_name ?? "Anonymous";
  const avatarLetter = post.author?.display_name?.charAt(0).toUpperCase() ?? "A";
  const handlePrivacyChange = (next: boolean) =>
    setPost((prev) => (prev ? { ...prev, is_private: next } : prev));

  return (
    <AppShell>
      <article className="pb-24 pt-6">
      <Link to="/" className="text-xs text-muted-foreground hover:text-foreground">Back</Link>

      <header className="mt-6">
        <div className="flex items-center gap-2">
          {post.category && (
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-primary">
              {post.category.name}
            </p>
          )}
          {post.is_private && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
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
              <div className="text-xs text-muted-foreground">
                {format(new Date(date), "MMM d, yyyy")} | {readMinutes} min read | {wordCount.toLocaleString()} words
              </div>
            </div>
          </div>
          <ShareButton title={post.title} />
        </div>
      </header>

      {post.cover_image_url && (
        <SafeSection>
          <PostImages images={[post.cover_image_url]} className="mt-8" />
        </SafeSection>
      )}

      <div className="prose-post mt-10">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[[rehypeRaw, { allowDangerousHtml: false }], [rehypeSanitize, markdownSchema]]}
          components={{
            img: ({ node, ...props }) => (
              <img {...props} loading="lazy" alt={props.alt ?? ""} />
            ),
            a: ({ node, ...props }) => (
              <a {...props} target={props.href?.startsWith("http") ? "_blank" : undefined} rel="noopener noreferrer" />
            ),
          }}
        >
          {post.content}
        </ReactMarkdown>
      </div>


      <div className="mt-12 flex items-center justify-between border-y border-border py-4">
        <SafeSection>
          <ReactionButtons target="post" id={post.id} />
        </SafeSection>
        <div className="flex items-center gap-1">
          <ReportDialog targetType="post" targetId={post.id} targetLabel={post.title} />
          <ShareButton title={post.title} />
        </div>
      </div>

      {isOwner && (
        <div className="mt-6 rounded-lg border border-border bg-card p-4">
          <div className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Author tools
          </div>
          <PostOwnerActions
            postId={post.id}
            slug={slug}
            isPrivate={post.is_private}
            onPrivacyChange={handlePrivacyChange}
          />
        </div>
      )}

      <SafeSection fallback={
        <p className="mt-12 text-center text-sm text-muted-foreground">Comments are temporarily unavailable.</p>
      }>
        <Comments postId={post.id} />
      </SafeSection>
      </article>
    </AppShell>
  );
}
