import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { uniqueSlug } from "@/lib/slug";
import { readingMinutes } from "@/lib/feed";
import { authenticateAgentRequest } from "@/lib/agent-auth.server";

const BASE_URL = "https://web.pixelabs.in";

const postInputSchema = z.object({
  title: z
    .string({ required_error: "Title is required" })
    .trim()
    .min(3, "Title must be at least 3 characters")
    .max(250, "Title cannot exceed 250 characters"),
  content: z
    .string({ required_error: "Content is required" })
    .trim()
    .min(10, "Content must be at least 10 characters")
    .max(100_000, "Content cannot exceed 100,000 characters (~15,000 words)"),
  excerpt: z.string().trim().max(500, "Excerpt cannot exceed 500 characters").optional().nullable(),
  category: z.string().trim().optional().nullable(),
  cover_image_url: z
    .string()
    .trim()
    .url("Invalid cover image URL")
    .optional()
    .nullable()
    .or(z.literal("")),
  cover_image_ai: z.boolean().optional().default(false),
  publish: z.boolean().optional().default(true),
});

function getRequestIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "127.0.0.1"
  );
}

function getPublicSupabase() {
  const url = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase backend not configured");
  return createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export const Route = createFileRoute("/api/v1/posts/")({
  server: {
    handlers: {
      /**
       * GET /api/v1/posts/
       * Public listing of published articles for AI agents, crawlers, and external systems.
       */
      GET: async ({ request }) => {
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
        const limitParam = parseInt(url.searchParams.get("limit") ?? "20", 10);
        const limit = Math.max(1, Math.min(isNaN(limitParam) ? 20 : limitParam, 100));
        const offsetParam = parseInt(url.searchParams.get("offset") ?? "0", 10);
        const offset = Math.max(0, isNaN(offsetParam) ? 0 : offsetParam);
        const categoryFilter = url.searchParams.get("category")?.trim();
        const authorFilter = url.searchParams.get("author")?.trim();

        try {
          const supabase = getPublicSupabase();

          let query = supabase
            .from("posts")
            .select(
              "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, published_at, created_at, author_id, category:categories(id, name, slug)",
              { count: "exact" },
            )
            .eq("published", true)
            .eq("is_private", false)
            .or("moderation_locked.is.null,moderation_locked.eq.false")
            .order("published_at", { ascending: false, nullsFirst: false })
            .range(offset, offset + limit - 1);

          if (authorFilter) {
            query = query.eq("author_id", authorFilter);
          }

          if (categoryFilter) {
            // Check if uuid or slug
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              categoryFilter,
            );
            if (isUuid) {
              query = query.eq("category_id", categoryFilter);
            }
          }

          const { data: posts, error, count } = await query;

          if (error) {
            return Response.json(
              { error: "database_error", message: error.message },
              { status: 500 },
            );
          }

          // Fetch author display profiles
          const authorIds = Array.from(
            new Set(
              (posts ?? []).map((p) => p.author_id).filter((id): id is string => Boolean(id)),
            ),
          );

          let authorMap = new Map<
            string,
            { username: string | null; display_name: string | null }
          >();
          if (authorIds.length > 0) {
            const { data: profiles } = await supabase
              .from("profiles")
              .select("id, username, display_name")
              .in("id", authorIds);

            if (profiles) {
              authorMap = new Map(
                profiles.map((p) => [
                  p.id,
                  { username: p.username ?? null, display_name: p.display_name ?? null },
                ]),
              );
            }
          }

          const items = (posts ?? []).map((p) => {
            const author = authorMap.get(p.author_id ?? "") ?? {
              username: null,
              display_name: "Pixelabs Author",
            };
            return {
              id: p.id,
              slug: p.slug,
              title: p.title,
              excerpt: p.excerpt,
              cover_image_url: p.cover_image_url,
              cover_image_ai: Boolean(p.cover_image_ai),
              reading_minutes: readingMinutes(p.content ?? ""),
              published_at: p.published_at,
              created_at: p.created_at,
              url: `${BASE_URL}/post/${p.slug}`,
              category: p.category,
              author,
            };
          });

          return Response.json(
            {
              data: items,
              pagination: {
                limit,
                offset,
                total: count ?? items.length,
                has_more: count ? offset + items.length < count : false,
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

      /**
       * POST /api/v1/posts/
       * Secure endpoint for agents and authors to publish articles.
       * Requires Bearer JWT or X-Agent-Key.
       */
      POST: async ({ request }) => {
        // 1. Strict Authentication Check
        const auth = await authenticateAgentRequest(request);
        if (!auth.authenticated || !auth.userId) {
          return Response.json(
            {
              error: "unauthorized",
              message:
                auth.error ?? "Authentication failed. Provide a valid Bearer token or X-Agent-Key.",
            },
            {
              status: 401,
              headers: {
                "WWW-Authenticate": 'Bearer error="invalid_token"',
                "Access-Control-Allow-Origin": "*",
              },
            },
          );
        }

        // 1b. Rate Limit Publishing (Max 10 articles per hour per author)
        try {
          const { bumpRateLimit } = await import("@/lib/server-rate-limit.server");
          const isPostLimited = await bumpRateLimit("api_posts_publish", auth.userId, 10, 3600);
          if (isPostLimited) {
            return Response.json(
              {
                error: "rate_limited",
                message: "Publishing limit reached: maximum 10 articles per hour per author.",
              },
              {
                status: 429,
                headers: { "Retry-After": "3600", "Access-Control-Allow-Origin": "*" },
              },
            );
          }
        } catch {
          // Pass through if rate limiter service key is unavailable in local dev
        }

        // 2. Parse & Validate Payload
        let jsonBody: unknown;
        try {
          jsonBody = await request.json();
        } catch {
          return Response.json(
            { error: "bad_request", message: "Malformed JSON payload in request body" },
            { status: 400 },
          );
        }

        const parseResult = postInputSchema.safeParse(jsonBody);
        if (!parseResult.success) {
          return Response.json(
            {
              error: "validation_error",
              issues: parseResult.error.issues.map((i) => ({
                path: i.path.join("."),
                message: i.message,
              })),
            },
            { status: 422 },
          );
        }

        const payload = parseResult.data;

        try {
          // Resolve client to use
          let writeClient: ReturnType<typeof getPublicSupabase>;
          if (auth.authType === "user_jwt" && auth.supabaseClient) {
            writeClient = auth.supabaseClient;
          } else {
            // Admin client for Agent API Key
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            writeClient = supabaseAdmin;
          }

          // Resolve Category ID if name or slug provided
          let resolvedCategoryId: string | null = null;
          if (payload.category) {
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              payload.category,
            );
            if (isUuid) {
              resolvedCategoryId = payload.category;
            } else {
              const { data: cat } = await writeClient
                .from("categories")
                .select("id")
                .or(`slug.eq.${payload.category.toLowerCase()},name.ilike.${payload.category}`)
                .maybeSingle();

              if (cat?.id) resolvedCategoryId = cat.id;
            }
          }

          const isPublish = payload.publish ?? true;
          const slug = uniqueSlug(payload.title);
          const words = payload.content.trim().split(/\s+/).filter(Boolean).length;
          const readingMinutes = Math.max(1, Math.round(words / 220));
          const nowIso = new Date().toISOString();

          // 3. Database Write (RLS enforced)
          const { data: newPost, error: insertError } = await writeClient
            .from("posts")
            .insert({
              author_id: auth.userId,
              title: payload.title,
              slug,
              excerpt: payload.excerpt ?? null,
              content: payload.content,
              cover_image_url: payload.cover_image_url || null,
              cover_image_ai: payload.cover_image_ai ?? false,
              category_id: resolvedCategoryId,
              published: isPublish,
              is_private: !isPublish,
              reading_minutes: readingMinutes,
              published_at: isPublish ? nowIso : null,
            })
            .select("id, slug, title, published, published_at")
            .single();

          if (insertError || !newPost) {
            return Response.json(
              {
                error: "publish_failed",
                message: insertError?.message ?? "Unable to create article in database",
              },
              { status: 500 },
            );
          }

          // 4. Side Effects for Published Articles
          if (isPublish) {
            try {
              const { broadcastPublishedContent } = await import("@/lib/push-broadcast.server");
              await broadcastPublishedContent("post", newPost.id, auth.userId).catch(
                () => undefined,
              );
            } catch {
              /* Push broadcast is best effort */
            }

            try {
              const { syncPost } = await import("@/lib/content");
              await syncPost(newPost.slug).catch(() => undefined);
            } catch {
              /* Edge cache sync is best effort */
            }
          }

          return Response.json(
            {
              success: true,
              post: {
                id: newPost.id,
                slug: newPost.slug,
                title: newPost.title,
                url: `${BASE_URL}/post/${newPost.slug}`,
                published: newPost.published,
                published_at: newPost.published_at,
              },
            },
            {
              status: 201,
              headers: {
                "Content-Type": "application/json; charset=utf-8",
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
