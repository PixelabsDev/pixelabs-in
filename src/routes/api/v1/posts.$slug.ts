import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const BASE_URL = "https://web.pixelabs.in";

function getPublicSupabase() {
  const url = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase backend not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export const Route = createFileRoute("/api/v1/posts/$slug")({
  server: {
    handlers: {
      /**
       * GET /api/v1/posts/:slug
       * Retrieves full article details with content negotiation (JSON or pure Markdown).
       */
      GET: async ({ request, params }) => {
        const slug = params.slug;
        if (!slug) {
          return Response.json(
            { error: "bad_request", message: "Slug is required" },
            { status: 400 },
          );
        }

        const url = new URL(request.url);
        const formatMarkdown =
          url.searchParams.get("format") === "markdown" ||
          request.headers.get("accept")?.includes("text/markdown");

        try {
          const supabase = getPublicSupabase();

          const { data: post, error } = await supabase
            .from("posts")
            .select(
              "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, reading_minutes, published_at, created_at, updated_at, author_id, category:categories(id, name, slug)",
            )
            .eq("slug", slug)
            .eq("published", true)
            .eq("is_private", false)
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
                "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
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
                reading_minutes: post.reading_minutes,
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
                "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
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
