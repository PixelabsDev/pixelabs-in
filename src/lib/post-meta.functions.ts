import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export const getPostMeta = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const supabaseKey = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
      if (!supabaseUrl || !supabaseKey) {
        console.warn("getPostMeta: missing env vars, returning null for SSR fallback");
        return null;
      }
      const supabase = createClient<Database>(supabaseUrl, supabaseKey, {
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      const { data: post, error } = await supabase
        .from("posts")
        .select("title, excerpt, content, cover_image_url, published_at, is_private")
        .eq("slug", data.slug)
        .eq("published", true)
        .eq("is_private", false)
        .maybeSingle();
      if (error) {
        console.warn("getPostMeta: query error", error.message);
        return null;
      }
      return post ?? null;
    } catch (err) {
      console.warn("getPostMeta: caught error, returning null", err);
      return null;
    }
  });
