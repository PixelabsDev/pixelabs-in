import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";
import { pgLikePattern } from "@/lib/pg-filter";

export default defineTool({
  name: "search_posts",
  title: "Search posts",
  description: "Search published Pixelabs.in posts by title or content, newest first.",
  inputSchema: {
    query: z.string().trim().optional().describe("Optional text to match in the title or body."),
    limit: z.number().int().min(1).max(50).optional().describe("Max posts to return (default 10)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ query, limit }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    }
    const supabase = supabaseForUser(ctx);
    let request = supabase
      .from("posts")
      .select("id, slug, title, excerpt, published_at, created_at, author_id, is_private")
      .eq("published", true)
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(limit ?? 10);
    if (query)
      request = request.or(
        `title.ilike.${pgLikePattern(query)},content.ilike.${pgLikePattern(query)}`,
      );

    const { data, error } = await request;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data ?? []) }],
      structuredContent: { posts: data ?? [] },
    };
  },
});
