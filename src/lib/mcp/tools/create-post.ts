import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { uniqueSlug } from "@/lib/slug";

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
    const { data, error } = await supabase
      .from("posts")
      .insert({
        author_id: userId,
        title,
        content,
        excerpt: excerpt ?? null,
        slug: uniqueSlug(title),
        published,
        is_private: !published,
        published_at: published ? new Date().toISOString() : null,
      })
      .select("id, slug, title, published")
      .single();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    if (published) {
      const { broadcastPublishedContent } = await import("@/lib/push-broadcast.server");
      await broadcastPublishedContent("post", data.id, userId).catch(() => undefined);
    }
    return {
      content: [{ type: "text", text: JSON.stringify(data) }],
      structuredContent: { post: data },
    };
  },
});
