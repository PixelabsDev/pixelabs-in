#!/usr/bin/env node

/**
 * Backfills existing published blog articles with Cloudflare Workers AI
 * (`@cf/cloudflare/clairic-flash` ONLY) metadata, SEO fields, FAQs, key
 * takeaways, technical entities, topic tags (`tags` / `post_tags`), and
 * moderation scores.
 *
 * Usage:
 *   node scripts/backfill-ai-posts.mjs [--limit 50] [--reanalyze] [--moderate-flagged] [--dry-run]
 *
 * Required env:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   Plus either:
 *     - WORKERS_AI_TOKEN (or CLOUDFLARE_API_TOKEN) for direct Workers AI REST API
 *     - CONTENT_API_URL + CONTENT_SYNC_TOKEN for the pixelabs-content Worker [ai] binding
 */

const CF_ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || "9625fe01935fe2d1dd51d4165f237a99";
const MODEL_ID = "@cf/cloudflare/clairic-flash";
const SPAM_BLOCK_THRESHOLD = 0.75;
const MAX_STATE_CHARS = 28_000;

function parseArgs(argv) {
  const out = { limit: 100, reanalyze: false, moderateFlagged: false, dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--reanalyze") out.reanalyze = true;
    else if (arg === "--moderate-flagged") out.moderateFlagged = true;
    else if (arg === "--dry-run") out.dryRun = true;
    else if (arg === "--limit" && argv[i + 1]) {
      out.limit = Math.max(1, Number(argv[++i]) || 100);
    }
  }
  return out;
}

function stripEmojis(s) {
  return String(s ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function clampDesc(raw, title) {
  const cleaned = stripEmojis(raw || title || "Read this article on Pixelabs.in.");
  if (cleaned.length <= 160) return cleaned;
  const sliced = cleaned.slice(0, 157);
  const idx = sliced.lastIndexOf(" ");
  return `${(idx > 100 ? sliced.slice(0, idx) : sliced).trimEnd()}...`;
}

function uniqueCsv(raw, max) {
  if (typeof raw !== "string") return [];
  const seen = new Set();
  const out = [];
  for (const part of raw.split(",")) {
    const clean = stripEmojis(part);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function normalizeTags(raw, category) {
  const parts = typeof raw === "string" ? raw.split(",") : [];
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const slug = p
      .toLowerCase()
      .trim()
      .replace(/^#/, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    if (!slug || slug.length < 2 || seen.has(slug)) continue;
    seen.add(slug);
    out.push(slug);
    if (out.length >= 6) break;
  }
  if (out.length === 0 && category) {
    const c = category
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (c) out.push(c);
  }
  return out;
}

function buildPayload(post) {
  const state = [
    `Title: ${String(post.title ?? "").trim()}`,
    post.category?.name ? `Category: ${post.category.name}` : null,
    post.excerpt ? `Excerpt: ${String(post.excerpt).trim()}` : null,
    "",
    String(post.content ?? "")
      .trim()
      .slice(0, MAX_STATE_CHARS),
  ]
    .filter((l) => l !== null)
    .join("\n");

  return {
    model: "clairic-flash",
    state,
    fields: {
      is_spam: {
        type: "boolean",
        nullable: false,
        instructions:
          "True if this article is spam, SEO backlink drop, scam, phishing, affiliate promotion disguised as an article, keyword stuffing, gibberish, or unsafe/malicious content; false for genuine writing.",
      },
      spam_confidence: {
        type: "number",
        decimals: 2,
        minimum: 0,
        maximum: 1,
        nullable: false,
        instructions:
          "Confidence score from 0.00 to 1.00 that this article is spam, scam, SEO manipulation, gibberish, or unsafe.",
      },
      flag_category: {
        type: "enum",
        enum: [
          "none",
          "spam_promotion",
          "scam_phishing",
          "seo_backlink",
          "keyword_stuffing",
          "gibberish",
          "unsafe_content",
        ],
        nullable: false,
        instructions: "Primary moderation category if problematic; otherwise none.",
      },
      flag_reason: {
        type: "text",
        knowledge: true,
        nullable: true,
        maxLength: 220,
        instructions:
          "Write one concise neutral sentence describing any spam, scam, SEO abuse, gibberish, or safety issue found in the text; return null only if the article is completely genuine and safe.",
      },
      seo_summary: {
        type: "object",
        nullable: false,
        instructions: "Extract SEO metadata and summary for this article without emojis.",
        properties: {
          meta_description: { type: "text" },
          keywords_csv: { type: "text" },
          audience_level: { type: "enum", enum: ["Beginner", "Intermediate", "Advanced"] },
          reading_minutes: { type: "number" },
        },
      },
      takeaways_and_entities: {
        type: "object",
        nullable: false,
        instructions:
          "Provide 3-4 distinct concise takeaway sentences (takeaway_1..4), comma-separated technical tools/languages/frameworks mentioned (tech_entities_csv), and 3-6 distinct lowercase kebab-case topic slugs (topic_tags_csv).",
        properties: {
          takeaway_1: { type: "text" },
          takeaway_2: { type: "text" },
          takeaway_3: { type: "text" },
          takeaway_4: { type: "text" },
          tech_entities_csv: { type: "text" },
          topic_tags_csv: { type: "text" },
        },
      },
      faqs: {
        type: "list",
        max_items: 4,
        items: {
          type: "object",
          properties: { question: { type: "text" }, answer: { type: "text" } },
        },
        instructions:
          "Extract distinct explicit Q&A pairs present in the article; empty list if none exist.",
      },
    },
  };
}

async function analyzePost(post, { contentUrl, syncToken, cfToken }) {
  if (contentUrl && syncToken) {
    const res = await fetch(`${contentUrl.replace(/\/+$/, "")}/ai/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${syncToken}`,
      },
      body: JSON.stringify({
        title: post.title,
        content: post.content,
        excerpt: post.excerpt ?? "",
        category: post.category?.name ?? "",
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.status === "ok") return data;
    }
  }

  if (!cfToken) {
    throw new Error("Missing WORKERS_AI_TOKEN / CLOUDFLARE_API_TOKEN or Worker credentials");
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/${MODEL_ID}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfToken}`,
      },
      body: JSON.stringify(buildPayload(post)),
    },
  );
  const json = await res.json();
  if (!res.ok || !json?.success || !json?.result?.answers) {
    throw new Error(json?.errors?.[0]?.message || `Workers AI HTTP ${res.status}`);
  }

  const a = json.result.answers;
  const isSpam = a.is_spam?.value === true;
  const scalar = typeof a.spam_confidence?.value === "number" ? a.spam_confidence.value : 0;
  const modelConf = typeof a.is_spam?.confidence === "number" ? a.is_spam.confidence : 0;
  const confidence = Number(
    Math.min(1, Math.max(0, isSpam ? Math.max(scalar, modelConf * 0.9) : scalar)).toFixed(2),
  );
  const blocked = (isSpam && confidence >= SPAM_BLOCK_THRESHOLD) || scalar >= 0.9;
  const seo = a.seo_summary?.value ?? {};
  const te = a.takeaways_and_entities?.value ?? {};
  const words = String(post.content ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  const takeaways = [];
  const seenTk = new Set();
  for (const k of ["takeaway_1", "takeaway_2", "takeaway_3", "takeaway_4"]) {
    const v = stripEmojis(te[k] ?? "");
    if (!v || seenTk.has(v.toLowerCase())) continue;
    seenTk.add(v.toLowerCase());
    takeaways.push(v);
  }
  const faqs = Array.isArray(a.faqs?.value)
    ? a.faqs.value
        .filter((f) => f && f.question && f.answer)
        .map((f) => ({ question: stripEmojis(f.question), answer: stripEmojis(f.answer) }))
    : [];

  return {
    status: "ok",
    model: MODEL_ID,
    analyzed_at: new Date().toISOString(),
    moderation: {
      is_spam: blocked || isSpam,
      blocked,
      confidence,
      category: a.flag_category?.value ?? "none",
      flag_reason: blocked || isSpam ? stripEmojis(a.flag_reason?.value || "") || null : null,
    },
    seo: {
      meta_description: clampDesc(seo.meta_description || post.excerpt, post.title),
      keywords: uniqueCsv(seo.keywords_csv, 8),
      faqs,
    },
    summary: {
      key_takeaways: takeaways,
      audience_level: ["Beginner", "Intermediate", "Advanced"].includes(seo.audience_level)
        ? seo.audience_level
        : "Intermediate",
      reading_minutes: Math.max(1, Math.round(words / 220)),
    },
    tech_entities: uniqueCsv(te.tech_entities_csv, 12),
    topic_tags: normalizeTags(te.topic_tags_csv, post.category?.name),
    usage: json.result.usage,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const cfToken =
    process.env.WORKERS_AI_TOKEN ||
    process.env.CLOUDFLARE_AI_TOKEN ||
    process.env.CLOUDFLARE_API_TOKEN;
  const contentUrl = process.env.CONTENT_API_URL || process.env.VITE_CONTENT_URL;
  const syncToken = process.env.CONTENT_SYNC_TOKEN;

  if (!supabaseUrl || !serviceKey) {
    console.error("Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
    process.exit(1);
  }

  const sbHeaders = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
  };

  const filter = args.reanalyze ? "" : "&ai_metadata=is.null";
  const res = await fetch(
    `${supabaseUrl}/rest/v1/posts?select=id,slug,title,excerpt,content,category:categories(name)&published=eq.true${filter}&order=published_at.desc.nullslast&limit=${args.limit}`,
    { headers: sbHeaders },
  );
  const posts = await res.json();
  if (!res.ok || !Array.isArray(posts)) {
    console.error("Failed to fetch posts:", posts);
    process.exit(1);
  }

  console.log(`Found ${posts.length} existing article(s) to analyze with ${MODEL_ID}.`);
  let okCount = 0;
  let flaggedCount = 0;

  for (const post of posts) {
    try {
      const analysis = await analyzePost(post, { contentUrl, syncToken, cfToken });
      if (analysis.moderation.blocked) flaggedCount += 1;
      console.log(
        `[${post.slug}] level=${analysis.summary.audience_level} tags=${analysis.topic_tags.join(",")} spam=${analysis.moderation.blocked} (${analysis.moderation.confidence})`,
      );
      if (args.dryRun) {
        okCount += 1;
        continue;
      }

      const patch = {
        ai_metadata: analysis,
        seo_description: analysis.seo.meta_description,
        seo_keywords: analysis.seo.keywords,
        tech_entities: analysis.tech_entities,
        reading_minutes: analysis.summary.reading_minutes,
        audience_level: analysis.summary.audience_level,
        ai_moderation_score: analysis.moderation.confidence,
        ...(args.moderateFlagged && analysis.moderation.blocked
          ? {
              is_private: true,
              moderation_locked: true,
              moderation_reason:
                analysis.moderation.flag_reason || "Flagged by automated content safety checks.",
            }
          : {}),
      };

      const patchRes = await fetch(`${supabaseUrl}/rest/v1/posts?id=eq.${post.id}`, {
        method: "PATCH",
        headers: { ...sbHeaders, Prefer: "return=minimal" },
        body: JSON.stringify(patch),
      });
      if (!patchRes.ok) {
        throw new Error(`PATCH failed: ${await patchRes.text()}`);
      }

      if (analysis.topic_tags.length > 0) {
        const tagRows = analysis.topic_tags.map((slug) => ({
          slug,
          name: slug
            .split("-")
            .filter(Boolean)
            .map((w) => w[0].toUpperCase() + w.slice(1))
            .join(" "),
        }));
        await fetch(`${supabaseUrl}/rest/v1/tags?on_conflict=slug`, {
          method: "POST",
          headers: { ...sbHeaders, Prefer: "resolution=ignore-duplicates,return=minimal" },
          body: JSON.stringify(tagRows),
        });
        const tagRes = await fetch(
          `${supabaseUrl}/rest/v1/tags?select=id,slug&slug=in.(${analysis.topic_tags.map((s) => encodeURIComponent(s)).join(",")})`,
          { headers: sbHeaders },
        );
        const resolvedTags = await tagRes.json();
        if (Array.isArray(resolvedTags) && resolvedTags.length > 0) {
          await fetch(`${supabaseUrl}/rest/v1/post_tags?post_id=eq.${post.id}`, {
            method: "DELETE",
            headers: sbHeaders,
          });
          await fetch(`${supabaseUrl}/rest/v1/post_tags`, {
            method: "POST",
            headers: { ...sbHeaders, Prefer: "return=minimal" },
            body: JSON.stringify(resolvedTags.map((t) => ({ post_id: post.id, tag_id: t.id }))),
          });
        }
      }
      okCount += 1;
    } catch (err) {
      console.error(`[${post.slug}] ERROR:`, err instanceof Error ? err.message : String(err));
    }
  }

  console.log(`Done. Processed ${okCount}/${posts.length}, flagged=${flaggedCount}.`);
}

main();
