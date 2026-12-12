import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { createPostWithAiPipeline } from "@/lib/ai-post-pipeline.server";

export default defineTool({
  name: "create_post",
  title: "Create post",
  description:
    "Create a post authored by the signed-in user. Defaults to an unpublished private draft unless publish is true.",
  inputSchema: {
    title: z.string().trim().min(1).describe("Post title."),
    content: z.string().trim().min(1).describe("Post body in markdown."),
    excerpt: z.string().trim().optional().describe("Optional short summary shown in listings."),
    publish: z
      .boolean()
      .optional()
      .describe("Publish immediately and make public (default false)."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ title, content, excerpt, publish }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    }
    const userId = ctx.getUserId();
    if (!userId) {
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    }
    const supabase = supabaseForUser(ctx);
    const published = publish === true;
    try {
      const outcome = await createPostWithAiPipeline({
        client: supabase,
        userId,
        title,
        content,
        excerpt: excerpt ?? null,
        publish: published,
      });

      if (outcome.blocked) {
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify({
                error: "moderation_blocked",
                flag_reason: outcome.moderation.flag_reason,
                confidence: outcome.moderation.confidence,
                post_id: outcome.postId,
                support_url: outcome.supportUrl,
              }),
            },
          ],
          isError: true,
        };
      }

      return {
        content: [{ type: "text", text: JSON.stringify(outcome.post) }],
        structuredContent: {
          post: outcome.post,
          ai: {
            status: outcome.analysis.status,
            model: outcome.analysis.model,
            audience_level: outcome.analysis.summary.audience_level,
            reading_minutes: outcome.analysis.summary.reading_minutes,
            key_takeaways: outcome.analysis.summary.key_takeaways,
            tech_entities: outcome.analysis.tech_entities,
            topic_tags: outcome.analysis.topic_tags,
          },
        },
      };
    } catch (error) {
      return {
        content: [
          { type: "text", text: error instanceof Error ? error.message : "Failed to create post" },
        ],
        isError: true,
      };
    }
  },
});
