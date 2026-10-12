import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export const getPostMeta = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    try {
      const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
      const supabaseKey =
        process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY;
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
        .select("title, excerpt, content, cover_image_url, published_at, is_private, author_id")
        .eq("slug", data.slug)
        .eq("published", true)
        .eq("is_private", false)
        .maybeSingle();
      if (error) {
        console.warn("getPostMeta: query error", error.message);
        return null;
      }
      if (!post) {
        // Nothing publicly available for this slug. Use the service role to
        // tell "no such post" apart from "exists, but private or unpublished"
        // — a takedown must not leave an empty, indexable page behind (Google
        // reports those as soft 404s).
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: hidden } = await supabaseAdmin
            .from("posts")
            .select("id")
            .eq("slug", data.slug)
            .maybeSingle();
          if (hidden) {
            return {
              unavailable: true as const,
              title: null,
              excerpt: null,
              content: null,
              cover_image_url: null,
              published_at: null,
              is_private: true,
              author_id: null,
              author_name: null,
            };
          }
        } catch {
          // fall through and treat it as missing
        }
        return null;
      }

      // Author name for citation_author (Google Scholar / SEO meta tags).
      let author_name: string | null = null;
      if (post.author_id) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("display_name")
          .eq("id", post.author_id)
          .maybeSingle();
        author_name = profile?.display_name ?? null;
      }
      return { ...post, author_name, unavailable: false as const };
    } catch (err) {
      console.warn("getPostMeta: caught error, returning null", err);
      return null;
    }
  });
