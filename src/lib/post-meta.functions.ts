import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export const getPostMeta = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    const supabase = createClient<Database>(
      process.env.SUPABASE_URL!,
      process.env.SUPABASE_PUBLISHABLE_KEY!,
      {
        auth: {
          storage: undefined,
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );
    // Select ALL fields needed to render the post server-side (SSR),
    // including the article content so search engines can crawl it.
    const { data: post } = await supabase
      .from("posts")
      .select("id, title, excerpt, content, cover_image_url, published_at, created_at, author_id, is_private, category:categories(name, slug)")
      .eq("slug", data.slug)
      .eq("published", true)
      .eq("is_private", false)
      .maybeSingle();
    return post ?? null;
  });
