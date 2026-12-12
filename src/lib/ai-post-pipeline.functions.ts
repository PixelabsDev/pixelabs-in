import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type {
  BackfillBatchResult,
  BackfillItemSummary,
  PublishOutcome,
} from "@/lib/ai-post-pipeline.server";

const publishPostSchema = z.object({
  title: z.string().trim().min(1).max(250),
  content: z.string().trim().min(1).max(100_000),
  excerpt: z.string().trim().max(500).nullable().optional(),
  cover_image_url: z.string().trim().nullable().optional(),
  cover_image_ai: z.boolean().optional().default(false),
  category_id: z.string().uuid().nullable().optional(),
  publish: z.boolean().optional().default(true),
});

const updatePostSchema = z.object({
  postId: z.string().uuid(),
  slug: z.string().trim().min(1).max(200),
  title: z.string().trim().min(1).max(250),
  content: z.string().trim().min(1).max(100_000),
  excerpt: z.string().trim().max(500).nullable().optional(),
  cover_image_url: z.string().trim().nullable().optional(),
  cover_image_ai: z.boolean().optional().default(false),
  category_id: z.string().uuid().nullable().optional(),
  is_private: z.boolean(),
});

export const publishArticleWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => publishPostSchema.parse(d))
  .handler(async ({ data, context }): Promise<PublishOutcome> => {
    const bearerToken = getRequest()?.headers.get("authorization") ?? null;
    const { createPostWithAiPipeline } = await import("./ai-post-pipeline.server");
    return createPostWithAiPipeline({
      client: context.supabase,
      userId: context.userId,
      bearerToken,
      title: data.title,
      content: data.content,
      excerpt: data.excerpt,
      cover_image_url: data.cover_image_url,
      cover_image_ai: data.cover_image_ai,
      category_id: data.category_id,
      publish: data.publish,
    });
  });

export const updateArticleWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) => updatePostSchema.parse(d))
  .handler(async ({ data, context }): Promise<PublishOutcome> => {
    const bearerToken = getRequest()?.headers.get("authorization") ?? null;
    const { updatePostWithAiPipeline } = await import("./ai-post-pipeline.server");
    return updatePostWithAiPipeline({
      client: context.supabase,
      userId: context.userId,
      bearerToken,
      postId: data.postId,
      slug: data.slug,
      title: data.title,
      content: data.content,
      excerpt: data.excerpt,
      cover_image_url: data.cover_image_url,
      cover_image_ai: data.cover_image_ai,
      category_id: data.category_id,
      is_private: data.is_private,
    });
  });

export const backfillExistingPostsWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        limit: z.number().int().min(1).max(20).optional().default(5),
        reanalyze: z.boolean().optional().default(false),
        moderateFlagged: z.boolean().optional().default(false),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }): Promise<BackfillBatchResult> => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const bearerToken = getRequest()?.headers.get("authorization") ?? null;
    const { backfillExistingPostsWithAiPipeline } = await import("./ai-post-pipeline.server");
    return backfillExistingPostsWithAiPipeline({
      limit: data.limit,
      reanalyze: data.reanalyze,
      moderateFlagged: data.moderateFlagged,
      bearerToken,
    });
  });

export const reanalyzePostWithAi = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d) =>
    z
      .object({
        postId: z.string().uuid(),
        moderateFlagged: z.boolean().optional().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<BackfillItemSummary> => {
    const { data: role } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (!role) throw new Error("Forbidden");

    const bearerToken = getRequest()?.headers.get("authorization") ?? null;
    const { reanalyzePostByIdWithAiPipeline } = await import("./ai-post-pipeline.server");
    return reanalyzePostByIdWithAiPipeline({
      postId: data.postId,
      moderateFlagged: data.moderateFlagged,
      bearerToken,
    });
  });
