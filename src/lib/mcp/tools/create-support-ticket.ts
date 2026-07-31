import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "create_support_ticket",
  title: "Create support ticket",
  description: "Open a support ticket on Pixelabs.in as the signed-in user.",
  inputSchema: {
    title: z.string().trim().min(1).describe("Short summary of the request."),
    body: z.string().trim().min(1).describe("Full description of the issue or request."),
    category: z
      .enum(["question", "bug", "pulse", "data_deletion", "other"])
      .optional()
      .describe("Ticket category (default question). pulse and data_deletion are always private."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ title, body, category }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    }
    const cat = category ?? "question";
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("support_tickets")
      .insert({
        author_id: ctx.getUserId(),
        title,
        body,
        category: cat,
        is_public: cat === "question" || cat === "bug",
      })
      .select("id, title, category, status, is_public, created_at")
      .single();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    return {
      content: [{ type: "text", text: JSON.stringify(data) }],
      structuredContent: { ticket: data },
    };
  },
});
