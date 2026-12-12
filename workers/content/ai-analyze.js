/**
 * Single-call publish-time AI moderation & metadata pipeline powered strictly by
 * Cloudflare Workers AI (`@cf/cloudflare/clairic-flash`).
 *
 * Exposes `POST /ai/analyze` on the `pixelabs-content` worker using the `[ai]`
 * binding (`env.AI.run("@cf/cloudflare/clairic-flash", ...)`).
 */

export const CLAIRIC_MODEL_ID = "@cf/cloudflare/clairic-flash";
export const SPAM_BLOCK_THRESHOLD = 0.75;
const MAX_STATE_CHARS = 28_000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

const CATEGORY_REASON_MAP = {
  spam_promotion: "Flagged for promotional or unsolicited marketing content.",
  scam_phishing: "Flagged for suspected scam, fraud, or phishing patterns.",
  seo_backlink: "Flagged for SEO link-building or backlink placement patterns.",
  keyword_stuffing: "Flagged for excessive keyword stuffing or repetitive text.",
  gibberish: "Flagged for incoherent, gibberish, or auto-generated noise.",
  unsafe_content: "Flagged for potentially malicious or unsafe content.",
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS,
    },
  });
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i += 1) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

async function authorizeAnalyze(request, env, { adminOnly = false } = {}) {
  const auth = request.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return false;
  const token = auth.slice(7).trim();
  if (!token) return false;

  if (env.SYNC_TOKEN && constantTimeEqual(token, env.SYNC_TOKEN)) {
    return true;
  }

  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) return false;

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_SERVICE_KEY,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return false;
    if (!adminOnly) return true;
    const user = await res.json().catch(() => null);
    if (!user?.id) return false;
    const roleRes = await fetch(
      `${SUPABASE_URL}/rest/v1/user_roles?select=role&user_id=eq.${encodeURIComponent(user.id)}&role=eq.admin`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        },
      },
    );
    const roles = await roleRes.json().catch(() => []);
    return Array.isArray(roles) && roles.length > 0;
  } catch {
    return false;
  }
}

function stripUnsafeText(input) {
  return String(input ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function clampDescription(raw, fallbackTitle) {
  const cleaned = stripUnsafeText(raw || fallbackTitle || "Read this article on Pixelabs.in.");
  if (cleaned.length <= 160) return cleaned;
  const sliced = cleaned.slice(0, 157);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}...`;
}

function uniqueStrings(list, max) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const clean = stripUnsafeText(item);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function splitCsv(raw, max) {
  if (typeof raw !== "string") return [];
  return uniqueStrings(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    max,
  );
}

function normalizeTopicTags(raw, category) {
  const parts = typeof raw === "string" ? raw.split(",") : Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const out = [];
  for (const part of parts) {
    const slug = String(part ?? "")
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
    const catSlug = String(category)
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (catSlug) out.push(catSlug);
  }
  return out;
}

function computeReadingMinutes(content) {
  const words = String(content ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function buildClairicPayload({ title, content, excerpt, category }) {
  const cleanTitle = String(title ?? "").trim();
  const cleanCategory = String(category ?? "").trim();
  const cleanExcerpt = String(excerpt ?? "").trim();
  const cleanContent = String(content ?? "")
    .trim()
    .slice(0, MAX_STATE_CHARS);

  const state = [
    `Title: ${cleanTitle}`,
    cleanCategory ? `Category: ${cleanCategory}` : null,
    cleanExcerpt ? `Excerpt: ${cleanExcerpt}` : null,
    "",
    cleanContent,
  ]
    .filter((line) => line !== null)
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
          properties: {
            question: { type: "text" },
            answer: { type: "text" },
          },
        },
        instructions:
          "Extract distinct explicit Q&A pairs present in the article; empty list if none exist.",
      },
    },
  };
}

export function buildFallbackResult({ title, content, excerpt, category }, fallbackReason) {
  const readingMinutes = computeReadingMinutes(content);
  const plain = stripUnsafeText(
    String(content ?? "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/[#*_>`~|]/g, " "),
  );
  return {
    status: "fallback",
    model: CLAIRIC_MODEL_ID,
    fallback_reason: fallbackReason,
    moderation: {
      is_spam: false,
      blocked: false,
      confidence: 0,
      category: "none",
      flag_reason: null,
    },
    seo: {
      meta_description: clampDescription(excerpt || plain, title),
      keywords: [],
      faqs: [],
    },
    summary: {
      key_takeaways: [],
      audience_level: "Intermediate",
      reading_minutes: readingMinutes,
    },
    tech_entities: [],
    topic_tags: normalizeTopicTags("", category),
  };
}

export function normalizeClairicResult(rawResult, input) {
  const answers = rawResult?.answers ?? {};
  const isSpam = answers.is_spam?.value === true;
  const flagCategory =
    typeof answers.flag_category?.value === "string" ? answers.flag_category.value : "none";
  const scalarSpamProb =
    typeof answers.spam_confidence?.value === "number" ? answers.spam_confidence.value : 0;
  const modelBoolConf =
    typeof answers.is_spam?.confidence === "number" ? answers.is_spam.confidence : 0;

  const confidence = Number(
    Math.min(
      1,
      Math.max(0, isSpam ? Math.max(scalarSpamProb, modelBoolConf * 0.9) : scalarSpamProb),
    ).toFixed(2),
  );
  const blocked = (isSpam && confidence >= SPAM_BLOCK_THRESHOLD) || scalarSpamProb >= 0.9;

  const rawReason = stripUnsafeText(answers.flag_reason?.value ?? "");
  const fallbackCategoryReason = CATEGORY_REASON_MAP[flagCategory] ?? null;
  const flagReason =
    blocked || isSpam
      ? rawReason ||
        fallbackCategoryReason ||
        "Flagged by automated content safety and anti-spam checks."
      : null;

  const seoSummary =
    answers.seo_summary?.value && typeof answers.seo_summary.value === "object"
      ? answers.seo_summary.value
      : {};
  const takeawaysObj =
    answers.takeaways_and_entities?.value &&
    typeof answers.takeaways_and_entities.value === "object"
      ? answers.takeaways_and_entities.value
      : {};

  const audience = ["Beginner", "Intermediate", "Advanced"].includes(seoSummary.audience_level)
    ? seoSummary.audience_level
    : "Intermediate";

  const deterministicMinutes = computeReadingMinutes(input.content);
  const rawFaqs = Array.isArray(answers.faqs?.value) ? answers.faqs.value : [];
  const faqs = [];
  const seenQuestions = new Set();
  for (const item of rawFaqs) {
    if (!item || typeof item !== "object") continue;
    const question = stripUnsafeText(item.question ?? "");
    const answer = stripUnsafeText(item.answer ?? "");
    if (question.length < 8 || answer.length < 8) continue;
    const qKey = question.toLowerCase();
    if (seenQuestions.has(qKey)) continue;
    seenQuestions.add(qKey);
    faqs.push({ question, answer });
    if (faqs.length >= 4) break;
  }

  return {
    status: "ok",
    model: CLAIRIC_MODEL_ID,
    moderation: {
      is_spam: blocked || isSpam,
      blocked,
      confidence,
      category: flagCategory,
      flag_reason: flagReason,
    },
    seo: {
      meta_description: clampDescription(seoSummary.meta_description || input.excerpt, input.title),
      keywords: splitCsv(seoSummary.keywords_csv, 8),
      faqs,
    },
    summary: {
      key_takeaways: uniqueStrings(
        [
          takeawaysObj.takeaway_1,
          takeawaysObj.takeaway_2,
          takeawaysObj.takeaway_3,
          takeawaysObj.takeaway_4,
        ],
        4,
      ),
      audience_level: audience,
      reading_minutes: deterministicMinutes,
    },
    tech_entities: splitCsv(takeawaysObj.tech_entities_csv, 12),
    topic_tags: normalizeTopicTags(takeawaysObj.topic_tags_csv, input.category),
    usage: rawResult?.usage
      ? {
          input_tokens: rawResult.usage.input_tokens,
          output_tokens: rawResult.usage.output_tokens,
          passes: rawResult.usage.passes,
        }
      : undefined,
  };
}

export async function handleAiAnalyze(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }

  const authorized = await authorizeAnalyze(request, env);
  if (!authorized) {
    return json({ error: "unauthorized" }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  const excerpt = typeof body?.excerpt === "string" ? body.excerpt.trim() : "";
  const category = typeof body?.category === "string" ? body.category.trim() : "";

  if (!title || !content) {
    return json({ error: "title and content are required" }, 400);
  }

  const input = { title, content, excerpt, category };
  if (!env.AI || typeof env.AI.run !== "function") {
    return json(buildFallbackResult(input, "Workers AI binding is not configured"), 200);
  }

  try {
    const payload = buildClairicPayload(input);
    const result = await env.AI.run(CLAIRIC_MODEL_ID, payload);
    if (!result || !result.answers) {
      return json(buildFallbackResult(input, "Empty Workers AI response"), 200);
    }
    return json(normalizeClairicResult(result, input), 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("Clairic-flash Worker AI error:", message);
    return json(buildFallbackResult(input, message.slice(0, 200)), 200);
  }
}

async function syncTagsInSupabase(env, postId, topicTags) {
  if (!Array.isArray(topicTags) || topicTags.length === 0) return;
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
  const headers = {
    apikey: SUPABASE_SERVICE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
    "Content-Type": "application/json",
  };
  const tagRows = topicTags.map((slug) => ({
    slug,
    name: slug
      .split("-")
      .filter(Boolean)
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(" "),
  }));
  await fetch(`${SUPABASE_URL}/rest/v1/tags?on_conflict=slug`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(tagRows),
  });
  const slugFilter = topicTags.map((s) => encodeURIComponent(s)).join(",");
  const tagRes = await fetch(
    `${SUPABASE_URL}/rest/v1/tags?select=id,slug&slug=in.(${slugFilter})`,
    {
      headers,
    },
  );
  const resolved = await tagRes.json().catch(() => []);
  if (!Array.isArray(resolved) || resolved.length === 0) return;

  await fetch(`${SUPABASE_URL}/rest/v1/post_tags?post_id=eq.${encodeURIComponent(postId)}`, {
    method: "DELETE",
    headers,
  });
  await fetch(`${SUPABASE_URL}/rest/v1/post_tags`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=minimal" },
    body: JSON.stringify(resolved.map((t) => ({ post_id: postId, tag_id: t.id }))),
  });
}

export async function handleAiBackfill(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }
  if (request.method !== "POST") {
    return json({ error: "method_not_allowed" }, 405);
  }
  const authorized = await authorizeAnalyze(request, env, { adminOnly: true });
  if (!authorized) {
    return json({ error: "unauthorized" }, 401);
  }
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    return json({ error: "missing SUPABASE_URL or SUPABASE_SERVICE_KEY" }, 500);
  }
  if (!env.AI || typeof env.AI.run !== "function") {
    return json({ error: "Workers AI binding is not configured" }, 503);
  }

  const body = await request.json().catch(() => ({}));
  const limit = Math.max(1, Math.min(Number(body?.limit ?? 10) || 10, 25));
  const reanalyze = body?.reanalyze === true;
  const moderateFlagged = body?.moderateFlagged === true;

  const serviceHeaders = {
    apikey: SUPABASE_SERVICE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
  };
  const filter = reanalyze ? "" : "&ai_metadata=is.null";
  const fetchRes = await fetch(
    `${SUPABASE_URL}/rest/v1/posts?select=id,slug,title,excerpt,content,category:categories(name)&published=eq.true${filter}&order=published_at.desc.nullslast&limit=${limit}`,
    { headers: serviceHeaders },
  );
  const posts = await fetchRes.json().catch(() => null);
  if (!fetchRes.ok || !Array.isArray(posts)) {
    return json({ error: "failed_to_load_posts", detail: posts }, 502);
  }

  const results = [];
  for (const post of posts) {
    const input = {
      title: post.title ?? "",
      content: post.content ?? "",
      excerpt: post.excerpt ?? "",
      category: post.category?.name ?? "",
    };
    try {
      const raw = await env.AI.run(CLAIRIC_MODEL_ID, buildClairicPayload(input));
      const analysis =
        raw && raw.answers
          ? normalizeClairicResult(raw, input)
          : buildFallbackResult(input, "empty");
      const hold = Boolean(moderateFlagged && analysis.moderation.blocked);
      const patch = {
        ai_metadata: {
          ...analysis,
          analyzed_at: new Date().toISOString(),
        },
        seo_description: analysis.seo.meta_description,
        seo_keywords: analysis.seo.keywords,
        tech_entities: analysis.tech_entities,
        reading_minutes: analysis.summary.reading_minutes,
        audience_level: analysis.summary.audience_level,
        ai_moderation_score: analysis.moderation.confidence,
        ...(hold
          ? {
              is_private: true,
              moderation_locked: true,
              moderation_reason:
                analysis.moderation.flag_reason || "Flagged by automated content safety checks.",
            }
          : {}),
      };
      const patchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/posts?id=eq.${encodeURIComponent(post.id)}`,
        {
          method: "PATCH",
          headers: {
            ...serviceHeaders,
            "Content-Type": "application/json",
            Prefer: "return=minimal",
          },
          body: JSON.stringify(patch),
        },
      );
      if (!patchRes.ok) {
        const errText = await patchRes.text().catch(() => "");
        results.push({ id: post.id, slug: post.slug, ok: false, error: errText.slice(0, 160) });
        continue;
      }
      await syncTagsInSupabase(env, post.id, analysis.topic_tags).catch(() => undefined);
      results.push({
        id: post.id,
        slug: post.slug,
        ok: true,
        status: analysis.status,
        flagged: analysis.moderation.blocked,
        held: hold,
        tags: analysis.topic_tags,
      });
    } catch (err) {
      results.push({
        id: post.id,
        slug: post.slug,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return json({ processed: posts.length, results }, 200);
}
