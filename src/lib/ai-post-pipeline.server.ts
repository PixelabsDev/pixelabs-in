import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";
import { uniqueSlug } from "@/lib/slug";
import {
  buildClairicPostPayload,
  buildFallbackPostAnalysis,
  buildSupportAppealParams,
  buildSupportAppealUrl,
  CLAIRIC_MODEL_ID,
  normalizeClairicResponse,
  type ClairicRawResult,
  type PostAiAnalysis,
  type PostAnalysisInput,
  type PostModerationResult,
} from "@/lib/clairic-post";

const DEFAULT_CF_ACCOUNT_ID = "9625fe01935fe2d1dd51d4165f237a99";
const DEFAULT_CONTENT_URL = "https://content.pixelabs.in";
const AI_TIMEOUT_MS = 12_000;

export interface PublishOutcomeBlocked {
  blocked: true;
  postId: string | null;
  slug: string | null;
  moderation: PostModerationResult;
  supportAppeal: ReturnType<typeof buildSupportAppealParams>;
  supportUrl: string;
  analysis: PostAiAnalysis;
}

export interface PublishOutcomeApproved {
  blocked: false;
  post: {
    id: string;
    slug: string;
    title: string;
    published: boolean;
    is_private: boolean;
    published_at: string | null;
  };
  analysis: PostAiAnalysis;
}

export type PublishOutcome = PublishOutcomeBlocked | PublishOutcomeApproved;

function getContentWorkerUrl(): string {
  const raw =
    process.env.CONTENT_API_URL ||
    process.env.VITE_CONTENT_URL ||
    import.meta.env.VITE_CONTENT_URL ||
    DEFAULT_CONTENT_URL;
  return String(raw).replace(/\/+$/, "");
}

function looksLikeMissingColumnError(message: string | undefined): boolean {
  if (!message) return false;
  return /column .* does not exist|could not find the .* column|schema cache/i.test(message);
}

function getSupabaseAdminLazy() {
  return import("@/integrations/supabase/client.server").then((m) => m.supabaseAdmin);
}

/**
 * Calls Cloudflare Workers AI (`@cf/cloudflare/clairic-flash` ONLY) once per publish/edit.
 * Prefers the `pixelabs-content` Worker `[ai]` binding (`POST /ai/analyze`), then
 * falls back to the Cloudflare Workers AI REST API if configured, and finally
 * degrades gracefully to deterministic metadata on errors or rate limits.
 */
export async function analyzePostWithClairicFlash(
  input: PostAnalysisInput,
  opts?: { bearerToken?: string | null },
): Promise<PostAiAnalysis> {
  const contentUrl = getContentWorkerUrl();
  const workerBearer = process.env.CONTENT_SYNC_TOKEN || opts?.bearerToken || null;

  // 1. Worker [ai] binding endpoint (`POST /ai/analyze`)
  if (contentUrl && workerBearer) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
      const res = await fetch(`${contentUrl}/ai/analyze`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: workerBearer.startsWith("Bearer ")
            ? workerBearer
            : `Bearer ${workerBearer}`,
        },
        body: JSON.stringify({
          title: input.title,
          content: input.content,
          excerpt: input.excerpt ?? "",
          category: input.category ?? "",
        }),
      });
      clearTimeout(timer);

      if (res.ok) {
        const data = (await res.json().catch(() => null)) as PostAiAnalysis | null;
        if (data && data.status === "ok" && data.model === CLAIRIC_MODEL_ID) {
          return {
            ...data,
            analyzed_at: data.analyzed_at ?? new Date().toISOString(),
          };
        }
      }
    } catch (err) {
      console.warn(
        "Worker /ai/analyze unavailable, checking REST fallback:",
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  // 2. Direct Cloudflare Workers AI REST API (`@cf/cloudflare/clairic-flash` only)
  const cfToken =
    process.env.WORKERS_AI_TOKEN ||
    process.env.CLOUDFLARE_AI_TOKEN ||
    process.env.CLOUDFLARE_API_TOKEN;
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || DEFAULT_CF_ACCOUNT_ID;

  if (cfToken) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${CLAIRIC_MODEL_ID}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfToken}`,
          },
          body: JSON.stringify(buildClairicPostPayload(input)),
        },
      );
      clearTimeout(timer);

      const json = (await res.json().catch(() => null)) as {
        success?: boolean;
        result?: ClairicRawResult;
        errors?: Array<{ message?: string }>;
      } | null;

      if (res.ok && json?.success && json.result?.answers) {
        return normalizeClairicResponse(json.result, input);
      }

      const reason =
        res.status === 429
          ? "Workers AI rate limit reached"
          : json?.errors?.[0]?.message || `Workers AI HTTP ${res.status}`;
      console.warn("Clairic-flash REST fallback triggered:", reason);
      return buildFallbackPostAnalysis(input, reason);
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Workers AI request failed";
      console.warn("Clairic-flash REST error:", reason);
      return buildFallbackPostAnalysis(input, reason);
    }
  }

  return buildFallbackPostAnalysis(input, "Workers AI credentials not configured");
}

async function syncPostTopicTags(postId: string, topicTags: string[]) {
  if (!topicTags.length) return;
  try {
    const supabaseAdmin = await getSupabaseAdminLazy();
    const tagRows = topicTags.map((slug) => ({
      slug,
      name: slug
        .split("-")
        .filter(Boolean)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(" "),
    }));

    const { error: upsertError } = await supabaseAdmin
      .from("tags")
      .upsert(tagRows, { onConflict: "slug", ignoreDuplicates: true });
    if (upsertError) {
      console.warn("tags upsert skipped:", upsertError.message);
      return;
    }

    const { data: resolvedTags, error: fetchError } = await supabaseAdmin
      .from("tags")
      .select("id, slug")
      .in("slug", topicTags);
    if (fetchError || !resolvedTags?.length) return;

    await supabaseAdmin.from("post_tags").delete().eq("post_id", postId);
    await supabaseAdmin
      .from("post_tags")
      .insert(resolvedTags.map((t) => ({ post_id: postId, tag_id: t.id })));
  } catch (err) {
    console.warn("syncPostTopicTags skipped:", err instanceof Error ? err.message : String(err));
  }
}

async function resolveCategoryName(
  client: SupabaseClient<Database>,
  categoryId: string | null | undefined,
): Promise<string | null> {
  if (!categoryId) return null;
  const { data } = await client
    .from("categories")
    .select("name")
    .eq("id", categoryId)
    .maybeSingle();
  return data?.name ?? null;
}

function buildAiColumns(analysis: PostAiAnalysis) {
  return {
    ai_metadata: {
      status: analysis.status,
      model: analysis.model,
      analyzed_at: analysis.analyzed_at ?? new Date().toISOString(),
      fallback_reason: analysis.fallback_reason ?? null,
      moderation: analysis.moderation,
      seo: analysis.seo,
      summary: analysis.summary,
      tech_entities: analysis.tech_entities,
      topic_tags: analysis.topic_tags,
      usage: analysis.usage ?? null,
    } as unknown as Json,
    seo_description: analysis.seo.meta_description,
    seo_keywords: analysis.seo.keywords,
    tech_entities: analysis.tech_entities,
    reading_minutes: analysis.summary.reading_minutes,
    audience_level: analysis.summary.audience_level,
    ai_moderation_score: analysis.moderation.confidence,
  };
}

async function lockHeldPost(
  postId: string,
  reason: string,
  analysis: PostAiAnalysis,
  action: "post_auto_held_ai",
) {
  try {
    const supabaseAdmin = await getSupabaseAdminLazy();
    const aiCols = buildAiColumns(analysis);
    const { error } = await supabaseAdmin
      .from("posts")
      .update({
        published: false,
        is_private: true,
        moderation_locked: true,
        moderation_reason: reason,
        ...aiCols,
      })
      .eq("id", postId);

    if (error && looksLikeMissingColumnError(error.message)) {
      await supabaseAdmin
        .from("posts")
        .update({
          published: false,
          is_private: true,
          moderation_locked: true,
          moderation_reason: reason,
        })
        .eq("id", postId);
    }

    await supabaseAdmin.from("moderation_log").insert({
      admin_id: null,
      action,
      target_type: "post",
      target_id: postId,
      reason,
    });
  } catch (err) {
    console.warn("lockHeldPost fallback:", err instanceof Error ? err.message : String(err));
  }
}

async function notifyAndSyncEdge(
  postId: string,
  slug: string,
  authorId: string,
  isPubliclyVisible: boolean,
  bearerToken?: string | null,
) {
  if (isPubliclyVisible) {
    try {
      const { broadcastPublishedContent } = await import("@/lib/push-broadcast.server");
      await broadcastPublishedContent("post", postId, authorId).catch(() => undefined);
    } catch {
      /* push broadcast is best effort */
    }
  }

  const contentUrl = getContentWorkerUrl();
  const authToken = bearerToken || process.env.CONTENT_SYNC_TOKEN;
  if (contentUrl && authToken) {
    try {
      await fetch(`${contentUrl}/sync-slug`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: authToken.startsWith("Bearer ") ? authToken : `Bearer ${authToken}`,
        },
        body: JSON.stringify({ slug }),
      });
    } catch {
      /* edge sync is best effort */
    }
  }
}

export async function createPostWithAiPipeline(args: {
  client: SupabaseClient<Database>;
  userId: string;
  bearerToken?: string | null;
  title: string;
  content: string;
  excerpt?: string | null;
  cover_image_url?: string | null;
  cover_image_ai?: boolean;
  category_id?: string | null;
  categoryName?: string | null;
  publish?: boolean;
}): Promise<PublishOutcome> {
  const wantPublish = args.publish ?? true;
  const cleanTitle = args.title.trim();
  const cleanContent = args.content.trim();
  const cleanExcerpt = args.excerpt?.trim() || null;
  const cleanCover = args.cover_image_url?.trim() || null;
  const categoryName =
    args.categoryName ?? (await resolveCategoryName(args.client, args.category_id));

  const analysis = await analyzePostWithClairicFlash(
    {
      title: cleanTitle,
      content: cleanContent,
      excerpt: cleanExcerpt,
      category: categoryName,
    },
    { bearerToken: args.bearerToken },
  );

  const slug = uniqueSlug(cleanTitle);

  if (analysis.moderation.blocked) {
    const flagReason =
      analysis.moderation.flag_reason || "Flagged by automated spam and content safety checks.";

    const { data: held, error: holdErr } = await args.client
      .from("posts")
      .insert({
        author_id: args.userId,
        title: cleanTitle,
        slug,
        excerpt: cleanExcerpt,
        content: cleanContent,
        cover_image_url: cleanCover,
        cover_image_ai: cleanCover ? Boolean(args.cover_image_ai) : false,
        category_id: args.category_id || null,
        published: false,
        is_private: true,
        published_at: null,
      })
      .select("id, slug")
      .single();

    if (holdErr) {
      throw new Error(holdErr.message);
    }

    if (held?.id) {
      await lockHeldPost(held.id, flagReason, analysis, "post_auto_held_ai");
    }

    const postId = held?.id ?? null;
    const postSlug = held?.slug ?? slug;
    return {
      blocked: true,
      postId,
      slug: postSlug,
      moderation: { ...analysis.moderation, flag_reason: flagReason },
      supportAppeal: buildSupportAppealParams({
        title: cleanTitle,
        reason: flagReason,
        postId,
        slug: postSlug,
      }),
      supportUrl: buildSupportAppealUrl({
        title: cleanTitle,
        reason: flagReason,
        postId,
        slug: postSlug,
      }),
      analysis,
    };
  }

  const baseRow = {
    author_id: args.userId,
    title: cleanTitle,
    slug,
    excerpt: cleanExcerpt,
    content: cleanContent,
    cover_image_url: cleanCover,
    cover_image_ai: cleanCover ? Boolean(args.cover_image_ai) : false,
    category_id: args.category_id || null,
    published: wantPublish,
    is_private: !wantPublish,
    published_at: wantPublish ? new Date().toISOString() : null,
  };

  let createdRes = await args.client
    .from("posts")
    .insert({ ...baseRow, ...buildAiColumns(analysis) })
    .select("id, slug, title, published, is_private, published_at")
    .single();

  if (createdRes.error && looksLikeMissingColumnError(createdRes.error.message)) {
    createdRes = await args.client
      .from("posts")
      .insert(baseRow)
      .select("id, slug, title, published, is_private, published_at")
      .single();
  }

  if (createdRes.error || !createdRes.data) {
    throw new Error(createdRes.error?.message ?? "Unable to create article");
  }

  await syncPostTopicTags(createdRes.data.id, analysis.topic_tags);
  await notifyAndSyncEdge(
    createdRes.data.id,
    createdRes.data.slug,
    args.userId,
    Boolean(createdRes.data.published && !createdRes.data.is_private),
    args.bearerToken,
  );

  return {
    blocked: false,
    post: createdRes.data,
    analysis,
  };
}

export async function updatePostWithAiPipeline(args: {
  client: SupabaseClient<Database>;
  userId: string;
  bearerToken?: string | null;
  postId: string;
  slug: string;
  title: string;
  content: string;
  excerpt?: string | null;
  cover_image_url?: string | null;
  cover_image_ai?: boolean;
  category_id?: string | null;
  is_private: boolean;
}): Promise<PublishOutcome> {
  const { data: existing, error: existingErr } = await args.client
    .from("posts")
    .select("id, author_id, slug, published, published_at, is_private, moderation_locked")
    .eq("id", args.postId)
    .maybeSingle();

  if (existingErr) throw new Error(existingErr.message);
  if (!existing) throw new Error("Post not found");
  if (existing.author_id !== args.userId) throw new Error("Forbidden");

  const cleanTitle = args.title.trim();
  const cleanContent = args.content.trim();
  const cleanExcerpt = args.excerpt?.trim() || null;
  const cleanCover = args.cover_image_url?.trim() || null;
  const categoryName = await resolveCategoryName(args.client, args.category_id);

  const analysis = await analyzePostWithClairicFlash(
    {
      title: cleanTitle,
      content: cleanContent,
      excerpt: cleanExcerpt,
      category: categoryName,
    },
    { bearerToken: args.bearerToken },
  );

  if (analysis.moderation.blocked) {
    const flagReason =
      analysis.moderation.flag_reason || "Flagged by automated spam and content safety checks.";

    const { error: updateErr } = await args.client
      .from("posts")
      .update({
        title: cleanTitle,
        excerpt: cleanExcerpt,
        content: cleanContent,
        cover_image_url: cleanCover,
        cover_image_ai: cleanCover ? Boolean(args.cover_image_ai) : false,
        category_id: args.category_id || null,
        is_private: true,
      })
      .eq("id", args.postId);

    if (updateErr) throw new Error(updateErr.message);

    await lockHeldPost(args.postId, flagReason, analysis, "post_auto_held_ai");
    await notifyAndSyncEdge(args.postId, existing.slug, args.userId, false, args.bearerToken);

    return {
      blocked: true,
      postId: existing.id,
      slug: existing.slug,
      moderation: { ...analysis.moderation, flag_reason: flagReason },
      supportAppeal: buildSupportAppealParams({
        title: cleanTitle,
        reason: flagReason,
        postId: existing.id,
        slug: existing.slug,
      }),
      supportUrl: buildSupportAppealUrl({
        title: cleanTitle,
        reason: flagReason,
        postId: existing.id,
        slug: existing.slug,
      }),
      analysis,
    };
  }

  const nextPrivate = existing.moderation_locked ? true : args.is_private;
  const nextPublished = existing.moderation_locked ? false : true;
  const baseUpdate = {
    title: cleanTitle,
    excerpt: cleanExcerpt,
    content: cleanContent,
    cover_image_url: cleanCover,
    cover_image_ai: cleanCover ? Boolean(args.cover_image_ai) : false,
    category_id: args.category_id || null,
    is_private: nextPrivate,
    published: nextPublished,
    published_at:
      !nextPrivate && !existing.published_at ? new Date().toISOString() : existing.published_at,
  };

  let updatedRes = await args.client
    .from("posts")
    .update({ ...baseUpdate, ...buildAiColumns(analysis) })
    .eq("id", args.postId)
    .select("id, slug, title, published, is_private, published_at")
    .single();

  if (updatedRes.error && looksLikeMissingColumnError(updatedRes.error.message)) {
    updatedRes = await args.client
      .from("posts")
      .update(baseUpdate)
      .eq("id", args.postId)
      .select("id, slug, title, published, is_private, published_at")
      .single();
  }

  if (updatedRes.error || !updatedRes.data) {
    throw new Error(updatedRes.error?.message ?? "Unable to update article");
  }

  await syncPostTopicTags(updatedRes.data.id, analysis.topic_tags);
  const becamePublic = existing.is_private && !nextPrivate && !existing.moderation_locked;
  await notifyAndSyncEdge(
    updatedRes.data.id,
    updatedRes.data.slug,
    args.userId,
    becamePublic,
    args.bearerToken,
  );

  return {
    blocked: false,
    post: updatedRes.data,
    analysis,
  };
}

export interface BackfillItemSummary {
  id: string;
  slug: string;
  title: string;
  aiStatus: "ok" | "fallback";
  audienceLevel: string;
  tagsCount: number;
  flaggedSpam: boolean;
  heldPrivate: boolean;
  flagReason: string | null;
  error?: string;
}

export interface BackfillBatchResult {
  processed: number;
  updated: number;
  flagged: number;
  remaining: number;
  items: BackfillItemSummary[];
  migrationRequired?: boolean;
}

async function applyAiMetadataToExistingPost(args: {
  post: {
    id: string;
    slug: string;
    title: string;
    excerpt: string | null;
    content: string;
    is_private: boolean;
    moderation_locked: boolean;
    category: { name: string } | null;
  };
  moderateFlagged: boolean;
  bearerToken?: string | null;
}): Promise<BackfillItemSummary> {
  const supabaseAdmin = await getSupabaseAdminLazy();
  const analysis = await analyzePostWithClairicFlash(
    {
      title: args.post.title,
      content: args.post.content,
      excerpt: args.post.excerpt,
      category: args.post.category?.name ?? null,
    },
    { bearerToken: args.bearerToken },
  );

  const shouldHold = Boolean(args.moderateFlagged && analysis.moderation.blocked);
  const reason =
    analysis.moderation.flag_reason || "Flagged by automated spam and content safety checks.";

  const updatePayload: Database["public"]["Tables"]["posts"]["Update"] = {
    ...buildAiColumns(analysis),
    ...(shouldHold
      ? {
          is_private: true,
          moderation_locked: true,
          moderation_reason: reason,
        }
      : {}),
  };

  const { error } = await supabaseAdmin.from("posts").update(updatePayload).eq("id", args.post.id);
  if (error) {
    throw new Error(error.message);
  }

  await syncPostTopicTags(args.post.id, analysis.topic_tags);

  if (shouldHold) {
    await supabaseAdmin.from("moderation_log").insert({
      admin_id: null,
      action: "post_auto_held_ai_backfill",
      target_type: "post",
      target_id: args.post.id,
      reason,
    });
    await notifyAndSyncEdge(args.post.id, args.post.slug, "", false, args.bearerToken);
  }

  return {
    id: args.post.id,
    slug: args.post.slug,
    title: args.post.title,
    aiStatus: analysis.status,
    audienceLevel: analysis.summary.audience_level,
    tagsCount: analysis.topic_tags.length,
    flaggedSpam: analysis.moderation.blocked,
    heldPrivate: shouldHold,
    flagReason: analysis.moderation.flag_reason,
  };
}

export async function backfillExistingPostsWithAiPipeline(args: {
  limit?: number;
  reanalyze?: boolean;
  moderateFlagged?: boolean;
  bearerToken?: string | null;
}): Promise<BackfillBatchResult> {
  const supabaseAdmin = await getSupabaseAdminLazy();
  const batchSize = Math.max(1, Math.min(args.limit ?? 5, 20));

  let query = supabaseAdmin
    .from("posts")
    .select(
      "id, slug, title, excerpt, content, is_private, moderation_locked, category:categories(name)",
    )
    .eq("published", true)
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(batchSize);

  if (!args.reanalyze) {
    query = query.is("ai_metadata", null);
  }

  const { data: rows, error } = await query;
  if (error) {
    if (looksLikeMissingColumnError(error.message)) {
      return {
        processed: 0,
        updated: 0,
        flagged: 0,
        remaining: 0,
        items: [],
        migrationRequired: true,
      };
    }
    throw new Error(error.message);
  }

  const posts = (rows ?? []) as Array<{
    id: string;
    slug: string;
    title: string;
    excerpt: string | null;
    content: string;
    is_private: boolean;
    moderation_locked: boolean;
    category: { name: string } | null;
  }>;

  const items: BackfillItemSummary[] = [];
  let updated = 0;
  let flagged = 0;

  for (const post of posts) {
    try {
      const summary = await applyAiMetadataToExistingPost({
        post,
        moderateFlagged: Boolean(args.moderateFlagged),
        bearerToken: args.bearerToken,
      });
      items.push(summary);
      updated += 1;
      if (summary.flaggedSpam) flagged += 1;
    } catch (err) {
      items.push({
        id: post.id,
        slug: post.slug,
        title: post.title,
        aiStatus: "fallback",
        audienceLevel: "Intermediate",
        tagsCount: 0,
        flaggedSpam: false,
        heldPrivate: false,
        flagReason: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  let remaining = 0;
  if (!args.reanalyze) {
    const { count } = await supabaseAdmin
      .from("posts")
      .select("id", { count: "exact", head: true })
      .eq("published", true)
      .is("ai_metadata", null);
    remaining = count ?? 0;
  }

  return {
    processed: posts.length,
    updated,
    flagged,
    remaining,
    items,
  };
}

export async function reanalyzePostByIdWithAiPipeline(args: {
  postId: string;
  moderateFlagged?: boolean;
  bearerToken?: string | null;
}): Promise<BackfillItemSummary> {
  const supabaseAdmin = await getSupabaseAdminLazy();
  const { data: post, error } = await supabaseAdmin
    .from("posts")
    .select(
      "id, slug, title, excerpt, content, is_private, moderation_locked, category:categories(name)",
    )
    .eq("id", args.postId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!post) throw new Error("Post not found");

  return applyAiMetadataToExistingPost({
    post: post as unknown as {
      id: string;
      slug: string;
      title: string;
      excerpt: string | null;
      content: string;
      is_private: boolean;
      moderation_locked: boolean;
      category: { name: string } | null;
    },
    moderateFlagged: Boolean(args.moderateFlagged),
    bearerToken: args.bearerToken,
  });
}
