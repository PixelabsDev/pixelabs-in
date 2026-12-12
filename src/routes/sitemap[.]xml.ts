import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Canonical host: post pages declare https://web.pixelabs.in as their
// canonical, so sitemap URLs must match it — www URLs would all be
// redirects, which Google reports as "Page with redirect" and won't index.
const BASE_URL = "https://web.pixelabs.in";

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const entries: SitemapEntry[] = [
          { path: "/", changefreq: "daily", priority: "1.0" },
          { path: "/auth", changefreq: "monthly", priority: "0.3" },
          { path: "/terms", changefreq: "yearly", priority: "0.4" },
          { path: "/privacy", changefreq: "yearly", priority: "0.4" },
          { path: "/guidelines", changefreq: "yearly", priority: "0.4" },
          { path: "/new", changefreq: "monthly", priority: "0.3" },
          { path: "/reset-password", changefreq: "yearly", priority: "0.2" },
          { path: "/support", changefreq: "weekly", priority: "0.5" },
        ];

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
          const { data } = await supabase
            .from("posts")
            .select("slug, published_at, created_at")
            .eq("published", true)
            .eq("is_private", false)
            .or("moderation_locked.is.null,moderation_locked.eq.false")
            .order("published_at", { ascending: false });
          for (const p of data ?? []) {
            entries.push({
              path: `/post/${p.slug}`,
              lastmod: (p.published_at ?? p.created_at)?.slice(0, 10),
              changefreq: "weekly",
              priority: "0.8",
            });
          }
        } catch (err) {
          console.error("sitemap posts fetch failed", err);
        }

        const urls = entries.map((e) =>
          [
            `  <url>`,
            `    <loc>${BASE_URL}${e.path}</loc>`,
            e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
            e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
            e.priority ? `    <priority>${e.priority}</priority>` : null,
            `  </url>`,
          ]
            .filter(Boolean)
            .join("\n"),
        );

        const xml = [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
          ...urls,
          `</urlset>`,
        ].join("\n");

        return new Response(xml, {
          headers: {
            "Content-Type": "application/xml",
            "Cache-Control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
