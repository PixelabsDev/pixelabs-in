import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const notifyPublishedContent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ kind: z.enum(["note", "post"]), id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { broadcastPublishedContent } = await import("./push-broadcast.server");
    return broadcastPublishedContent(data.kind, data.id, context.userId);
  });
