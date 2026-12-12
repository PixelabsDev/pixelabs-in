import { describe, expect, test } from "bun:test";
import {
  buildArticleJsonLd,
  buildClairicPostPayload,
  buildFallbackPostAnalysis,
  buildFaqJsonLd,
  buildSupportAppealUrl,
  CLAIRIC_MODEL_ID,
  normalizeClairicResponse,
} from "../clairic-post";
import { handleAiAnalyze, handleAiBackfill } from "../../../workers/content/ai-analyze.js";

describe("clairic-post pipeline", () => {
  test("buildClairicPostPayload targets @cf/cloudflare/clairic-flash schema", () => {
    const payload = buildClairicPostPayload({
      title: "Edge Caching with Workers",
      category: "Technology",
      excerpt: "Fast edge caching guide.",
      content: "Cloudflare Workers and D1 let you cache content close to users.",
    });

    expect(payload.model).toBe("clairic-flash");
    expect(payload.state).toContain("Title: Edge Caching with Workers");
    expect(payload.state).toContain("Category: Technology");
    expect(payload.fields.is_spam.type).toBe("boolean");
    expect(payload.fields.seo_summary.type).toBe("object");
  });

  test("normalizeClairicResponse parses normal post metadata and JSON-LD cleanly", () => {
    const input = {
      title: "Building APIs on Workers",
      category: "Technology",
      content: Array.from({ length: 440 }, () => "word").join(" "),
    };

    const normalized = normalizeClairicResponse(
      {
        answers: {
          is_spam: { value: false, confidence: 0.99 },
          spam_confidence: { value: 0.02 },
          flag_category: { value: "none" },
          flag_reason: { value: null },
          seo_summary: {
            value: {
              meta_description: "Learn how to build fast edge APIs with TypeScript. 🚀",
              keywords_csv: "Cloudflare Workers, TypeScript, Edge API, typescript",
              audience_level: "Intermediate",
              reading_minutes: 2,
            },
          },
          takeaways_and_entities: {
            value: {
              takeaway_1: "Use Workers for low latency.",
              takeaway_2: "TypeScript keeps handlers safe.",
              takeaway_3: "Use Workers for low latency.",
              takeaway_4: "Validate payloads at the edge.",
              tech_entities_csv: "TypeScript, Cloudflare Workers, Wrangler CLI",
              topic_tags_csv: "cloudflare-workers, TypeScript, edge computing",
            },
          },
          faqs: {
            value: [
              {
                question: "Does Workers support TypeScript?",
                answer: "Yes, natively via Wrangler.",
              },
            ],
          },
        },
        usage: { input_tokens: 3200, output_tokens: 180, passes: 8 },
      },
      input,
    );

    expect(normalized.model).toBe(CLAIRIC_MODEL_ID);
    expect(normalized.moderation.blocked).toBe(false);
    expect(normalized.moderation.is_spam).toBe(false);
    expect(normalized.seo.meta_description).not.toContain("🚀");
    expect(normalized.seo.keywords).toEqual(["Cloudflare Workers", "TypeScript", "Edge API"]);
    expect(normalized.summary.key_takeaways).toEqual([
      "Use Workers for low latency.",
      "TypeScript keeps handlers safe.",
      "Validate payloads at the edge.",
    ]);
    expect(normalized.summary.audience_level).toBe("Intermediate");
    expect(normalized.summary.reading_minutes).toBe(2);
    expect(normalized.tech_entities).toEqual(["TypeScript", "Cloudflare Workers", "Wrangler CLI"]);
    expect(normalized.topic_tags).toEqual(["cloudflare-workers", "typescript", "edge-computing"]);
    expect(normalized.seo.faqs).toHaveLength(1);

    const articleLd = buildArticleJsonLd({
      title: input.title,
      description: normalized.seo.meta_description,
      url: "https://web.pixelabs.in/post/building-apis",
      publishedAt: "2026-12-12T00:00:00.000Z",
      updatedAt: "2026-12-12T00:00:00.000Z",
      authorName: "Akhilesh",
      authorUsername: "akhilesh",
      categoryName: "Technology",
      keywords: normalized.seo.keywords,
      wordCount: 440,
    });
    expect(articleLd["@type"]).toBe("Article");
    expect(articleLd.author).toEqual({
      "@type": "Person",
      name: "Akhilesh",
      url: "https://web.pixelabs.in/u/akhilesh",
    });

    const faqLd = buildFaqJsonLd(normalized.seo.faqs);
    expect(faqLd?.["@type"]).toBe("FAQPage");
    expect(faqLd?.mainEntity).toHaveLength(1);
    expect(buildFaqJsonLd([])).toBeNull();
  });

  test("blocks high-confidence spam and builds support appeal link", () => {
    const normalized = normalizeClairicResponse(
      {
        answers: {
          is_spam: { value: true, confidence: 0.98 },
          spam_confidence: { value: 0.94 },
          flag_category: { value: "seo_backlink" },
          flag_reason: { value: "Promotional backlink spam and deceptive giveaway links." },
        },
      },
      { title: "Free Crypto Giveaway", content: "Click https://scam.example now!" },
    );

    expect(normalized.moderation.is_spam).toBe(true);
    expect(normalized.moderation.blocked).toBe(true);
    expect(normalized.moderation.confidence).toBeGreaterThanOrEqual(0.75);
    expect(normalized.moderation.flag_reason).toContain("Promotional backlink spam");

    const supportUrl = buildSupportAppealUrl({
      title: "Free Crypto Giveaway",
      reason: normalized.moderation.flag_reason!,
      postId: "11111111-1111-1111-1111-111111111111",
      slug: "free-crypto-giveaway-abc12",
    });
    const parsed = new URL(supportUrl);
    expect(parsed.pathname).toBe("/support/new");
    expect(parsed.searchParams.get("category")).toBe("pulse");
    expect(parsed.searchParams.get("title")).toContain("Free Crypto Giveaway");
    expect(parsed.searchParams.get("body")).toContain("11111111-1111-1111-1111-111111111111");
  });

  test("buildFallbackPostAnalysis recovers gracefully without blocking", () => {
    const fallback = buildFallbackPostAnalysis(
      {
        title: "Resilient Pipelines",
        category: "Engineering",
        content: "# Title\n\nSome clean technical prose about retries and fallbacks.",
      },
      "429 rate limited",
    );
    expect(fallback.status).toBe("fallback");
    expect(fallback.moderation.blocked).toBe(false);
    expect(fallback.summary.reading_minutes).toBe(1);
    expect(fallback.topic_tags).toEqual(["engineering"]);
  });
});

describe("worker handleAiAnalyze", () => {
  test("rejects unauthenticated requests with 401", async () => {
    const req = new Request("https://content.pixelabs.in/ai/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test", content: "Hello world" }),
    });
    const res = await handleAiAnalyze(req, { SYNC_TOKEN: "secret-token" });
    expect(res.status).toBe(401);
  });

  test("invokes @cf/cloudflare/clairic-flash via env.AI binding and falls back on error", async () => {
    let calledModel = "";
    const okReq = new Request("https://content.pixelabs.in/ai/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer secret-token",
      },
      body: JSON.stringify({
        title: "Test Post",
        content: "TypeScript and Cloudflare Workers guide.",
        category: "Technology",
      }),
    });

    const okRes = await handleAiAnalyze(okReq, {
      SYNC_TOKEN: "secret-token",
      AI: {
        async run(model: string) {
          calledModel = model;
          return {
            answers: {
              is_spam: { value: false, confidence: 0.99 },
              spam_confidence: { value: 0.01 },
              flag_category: { value: "none" },
              flag_reason: { value: null },
              seo_summary: {
                value: {
                  meta_description: "TypeScript and Cloudflare Workers guide.",
                  keywords_csv: "TypeScript, Cloudflare Workers",
                  audience_level: "Beginner",
                },
              },
              takeaways_and_entities: {
                value: {
                  takeaway_1: "Build quickly with TypeScript.",
                  tech_entities_csv: "TypeScript, Cloudflare Workers",
                  topic_tags_csv: "typescript, cloudflare-workers",
                },
              },
              faqs: { value: [] },
            },
          };
        },
      },
    });
    expect(okRes.status).toBe(200);
    expect(calledModel).toBe("@cf/cloudflare/clairic-flash");
    const okJson = await okRes.json();
    expect(okJson.status).toBe("ok");
    expect(okJson.moderation.blocked).toBe(false);
    expect(okJson.summary.audience_level).toBe("Beginner");

    // Graceful fallback when AI binding throws rate-limit error
    const errReq = new Request("https://content.pixelabs.in/ai/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer secret-token",
      },
      body: JSON.stringify({
        title: "Fallback Test",
        content: "Body content for fallback test.",
      }),
    });
    const errRes = await handleAiAnalyze(errReq, {
      SYNC_TOKEN: "secret-token",
      AI: {
        async run() {
          throw new Error("429: daily neuron limit exceeded");
        },
      },
    });
    expect(errRes.status).toBe(200);
    const errJson = await errRes.json();
    expect(errJson.status).toBe("fallback");
    expect(errJson.moderation.blocked).toBe(false);
    expect(errJson.fallback_reason).toContain("429");
  });

  test("handleAiBackfill requires auth and enriches existing posts via env.AI", async () => {
    const unauthReq = new Request("https://content.pixelabs.in/ai/backfill", { method: "POST" });
    const unauthRes = await handleAiBackfill(unauthReq, { SYNC_TOKEN: "secret-token" });
    expect(unauthRes.status).toBe(401);

    const originalFetch = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url.includes("/rest/v1/posts?select=")) {
        return new Response(
          JSON.stringify([
            {
              id: "22222222-2222-2222-2222-222222222222",
              slug: "legacy-post",
              title: "Legacy Post",
              excerpt: "Old article excerpt.",
              content: "TypeScript guide written before AI metadata.",
              category: { name: "Technology" },
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/rest/v1/tags?select=")) {
        return new Response(JSON.stringify([{ id: "tag-1", slug: "typescript" }]), { status: 200 });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    try {
      const req = new Request("https://content.pixelabs.in/ai/backfill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer secret-token",
        },
        body: JSON.stringify({ limit: 5 }),
      });

      const res = await handleAiBackfill(req, {
        SYNC_TOKEN: "secret-token",
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_KEY: "service-key",
        AI: {
          async run() {
            return {
              answers: {
                is_spam: { value: false, confidence: 0.99 },
                spam_confidence: { value: 0.01 },
                flag_category: { value: "none" },
                flag_reason: { value: null },
                seo_summary: {
                  value: {
                    meta_description: "TypeScript guide.",
                    keywords_csv: "TypeScript",
                    audience_level: "Intermediate",
                  },
                },
                takeaways_and_entities: {
                  value: {
                    takeaway_1: "Covers TypeScript fundamentals.",
                    tech_entities_csv: "TypeScript",
                    topic_tags_csv: "typescript",
                  },
                },
                faqs: { value: [] },
              },
            };
          },
        },
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.processed).toBe(1);
      expect(data.results[0].ok).toBe(true);
      expect(data.results[0].tags).toEqual(["typescript"]);
      expect(calls.some((c) => c.startsWith("PATCH ") && c.includes("/rest/v1/posts?id=eq."))).toBe(
        true,
      );
      expect(calls.some((c) => c.startsWith("POST ") && c.includes("/rest/v1/post_tags"))).toBe(
        true,
      );
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
