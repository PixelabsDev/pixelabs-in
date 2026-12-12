import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const BASE_URL = "https://web.pixelabs.in";

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const Route = createFileRoute("/feed.xml")({
  server: {
    handlers: {
      GET: async () => {
        let itemsXml = "";

        try {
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

          const { data: posts } = await supabase
            .from("posts")
            .select("title, slug, excerpt, published_at, created_at, author_id")
            .eq("published", true)
            .eq("is_private", false)
            .or("moderation_locked.is.null,moderation_locked.eq.false")
            .order("published_at", { ascending: false, nullsFirst: false })
            .limit(20);

          const authorIds = Array.from(
            new Set(
              (posts ?? []).map((p) => p.author_id).filter((id): id is string => Boolean(id)),
            ),
          );

          let profiles: { id: string; display_name: string }[] | null = null;
          if (authorIds.length) {
            const res = await supabase
              .from("profiles")
              .select("id, display_name")
              .in("id", authorIds);
            profiles = res.data as { id: string; display_name: string }[] | null;
          }
          const names = new Map((profiles ?? []).map((p) => [p.id, p.display_name]));

          itemsXml = (posts ?? [])
            .map((p) => {
              const url = new URL(`/post/${encodeURIComponent(p.slug)}`, BASE_URL).toString();
              const escapedUrl = xmlEscape(url);
              const pub = new Date(p.published_at ?? p.created_at ?? Date.now());
              const authorName = names.get(p.author_id ?? "") || "Pixelabs writer";
              return [
                "  <item>",
                `    <title>${xmlEscape(p.title ?? "")}</title>`,
                `    <link>${escapedUrl}</link>`,
                `    <guid isPermaLink="true">${escapedUrl}</guid>`,
                `    <pubDate>${pub.toUTCString()}</pubDate>`,
                `    <description>${xmlEscape(p.excerpt ?? "")}</description>`,
                `    <author>${xmlEscape(authorName)}</author>`,
                "  </item>",
              ].join("\n");
            })
            .join("\n");
        } catch (err) {
          console.error("feed.xml posts fetch failed", err);
        }

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">`,
          `  <channel>`,
          `    <title>Pixelabs.in</title>`,
          `    <link>${BASE_URL}</link>`,
          `    <description>Share thoughts, publish stories — latest posts from Pixelabs.in</description>`,
          `    <language>en</language>`,
          `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
          `    <atom:link href="${BASE_URL}/feed.xml" rel="self" type="application/rss+xml"/>`,
          itemsXml,
          `  </channel>`,
          `</rss>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/rss+xml; charset=utf-8",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
