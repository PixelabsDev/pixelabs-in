import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readingMinutes } from "@/lib/feed";
import { acceptsMarkdown } from "@/lib/html-to-markdown";
import { authenticateAgentRequest } from "@/lib/agent-auth.server";

const BASE_URL = "https://web.pixelabs.in";

function getPublicSupabase() {
  const url = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase backend not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

function getRequestIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "127.0.0.1"
  );
}

export const Route = createFileRoute("/api/v1/posts/$slug")({
  server: {
    handlers: {
      /**
       * GET /api/v1/posts/:slug
       * Retrieves full article details with content negotiation (JSON or pure Markdown).
       * Strictly respects RLS: private/draft posts return 404 to unauthenticated callers
       * but remain viewable by the authenticated author.
       */
      GET: async ({ request, params }) => {
        const slug = params.slug;
        if (!slug) {
          return Response.json(
            { error: "bad_request", message: "Slug is required" },
            { status: 400 },
          );
        }

        const clientIpAddr = getRequestIp(request);
        try {
          const { bumpRateLimit } = await import("@/lib/server-rate-limit.server");
          const isLimited = await bumpRateLimit("api_posts_read", clientIpAddr, 120, 60);
          if (isLimited) {
            return Response.json(
              {
                error: "rate_limited",
                message: "Too many requests. Please slow down (limit: 120 req/min).",
              },
              { status: 429, headers: { "Retry-After": "60", "Access-Control-Allow-Origin": "*" } },
            );
          }
        } catch {
          // Pass through if rate limiter service key is unavailable in local dev
        }

        const url = new URL(request.url);
        const formatMarkdown =
          url.searchParams.get("format") === "markdown" ||
          acceptsMarkdown(request.headers.get("accept"));

        try {
          // Check optional author authentication for draft/private preview
          let authUser: string | null = null;
          try {
            const auth = await authenticateAgentRequest(request);
            if (auth.authenticated && auth.userId) {
              authUser = auth.userId;
            }
          } catch {
            // Unauthenticated caller
          }

          const supabase = getPublicSupabase();

          const { data: post, error } = await supabase
            .from("posts")
            .select(
              "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, published, is_private, moderation_locked, published_at, created_at, updated_at, author_id, category:categories(id, name, slug)",
            )
            .eq("slug", slug)
            .maybeSingle();

          if (error) {
            return Response.json(
              { error: "database_error", message: error.message },
              { status: 500 },
            );
          }

          if (!post) {
            return Response.json(
              {
                error: "not_found",
                message: `Article with slug '${slug}' not found`,
              },
              { status: 404 },
            );
          }

          // Strict Authorization Enforcement:
          // Unauthenticated or third-party callers cannot view drafts, private posts, or moderation-locked posts.
          const isAuthor = authUser !== null && authUser === post.author_id;
          const isPubliclyVisible =
            Boolean(post.published) && !post.is_private && !post.moderation_locked;

          if (!isAuthor && !isPubliclyVisible) {
            return Response.json(
              {
                error: "not_found",
                message: `Article with slug '${slug}' not found or is private`,
              },
              { status: 404 },
            );
          }

          // Return pure Markdown directly if requested by caller
          if (formatMarkdown) {
            return new Response(post.content ?? "", {
              status: 200,
              headers: {
                "Content-Type": "text/markdown; charset=utf-8",
                "Cache-Control": isAuthor
                  ? "no-store"
                  : "public, max-age=60, stale-while-revalidate=300",
                "Access-Control-Allow-Origin": "*",
                "X-Article-Title": encodeURIComponent(post.title ?? ""),
                "X-Article-Slug": post.slug,
              },
            });
          }

          // Author profile details
          let authorInfo = { username: null as string | null, display_name: "Pixelabs Author" };
          if (post.author_id) {
            const { data: profile } = await supabase
              .from("profiles")
              .select("username, display_name")
              .eq("id", post.author_id)
              .maybeSingle();

            if (profile) {
              authorInfo = {
                username: profile.username ?? null,
                display_name: profile.display_name ?? "Pixelabs Author",
              };
            }
          }

          return Response.json(
            {
              data: {
                id: post.id,
                slug: post.slug,
                title: post.title,
                excerpt: post.excerpt,
                content: post.content,
                cover_image_url: post.cover_image_url,
                cover_image_ai: Boolean(post.cover_image_ai),
                reading_minutes: readingMinutes(post.content ?? ""),
                published_at: post.published_at,
                created_at: post.created_at,
                updated_at: post.updated_at,
                url: `${BASE_URL}/post/${post.slug}`,
                category: post.category,
                author: authorInfo,
              },
            },
            {
              headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": isAuthor
                  ? "no-store"
                  : "public, max-age=60, stale-while-revalidate=300",
                "Access-Control-Allow-Origin": "*",
              },
            },
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return Response.json({ error: "server_error", message: msg }, { status: 500 });
        }
      },
    },
  },
});
