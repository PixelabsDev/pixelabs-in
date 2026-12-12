export const CLAIRIC_MODEL_ID = "@cf/cloudflare/clairic-flash" as const;
export const SPAM_BLOCK_THRESHOLD = 0.75;
const MAX_STATE_CHARS = 28_000;
const SITE_URL = "https://web.pixelabs.in";

export type AudienceLevel = "Beginner" | "Intermediate" | "Advanced";

export interface PostFaqItem {
  question: string;
  answer: string;
}

export interface PostModerationResult {
  is_spam: boolean;
  blocked: boolean;
  confidence: number;
  category: string;
  flag_reason: string | null;
}

export interface PostAiAnalysis {
  status: "ok" | "fallback";
  model: typeof CLAIRIC_MODEL_ID;
  analyzed_at?: string;
  fallback_reason?: string;
  moderation: PostModerationResult;
  seo: {
    meta_description: string;
    keywords: string[];
    faqs: PostFaqItem[];
  };
  summary: {
    key_takeaways: string[];
    audience_level: AudienceLevel;
    reading_minutes: number;
  };
  tech_entities: string[];
  topic_tags: string[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    passes?: number;
  };
}

export interface PostAnalysisInput {
  title: string;
  content: string;
  excerpt?: string | null;
  category?: string | null;
}

const CATEGORY_REASON_MAP: Record<string, string> = {
  spam_promotion: "Flagged for promotional or unsolicited marketing content.",
  scam_phishing: "Flagged for suspected scam, fraud, or phishing patterns.",
  seo_backlink: "Flagged for SEO link-building or backlink placement patterns.",
  keyword_stuffing: "Flagged for excessive keyword stuffing or repetitive text.",
  gibberish: "Flagged for incoherent, gibberish, or auto-generated noise.",
  unsafe_content: "Flagged for potentially malicious or unsafe content.",
};

export function stripDecorativeEmojis(input: string): string {
  return String(input ?? "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function clampSeoDescription(
  raw: string | null | undefined,
  fallbackTitle?: string,
): string {
  const cleaned = stripDecorativeEmojis(
    raw ||
      fallbackTitle ||
      "Read this post on Pixelabs.in - a modern minimal blog for builders and writers.",
  );
  if (cleaned.length <= 160) return cleaned;
  const sliced = cleaned.slice(0, 157);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > 100 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}...`;
}

export function computeReadingMinutes(content: string): number {
  const words = String(content ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function computeWordCount(content: string): number {
  return String(content ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function uniqueStrings(list: Array<unknown>, max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const clean = stripDecorativeEmojis(item);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= max) break;
  }
  return out;
}

function splitCsv(raw: unknown, max: number): string[] {
  if (typeof raw !== "string") return [];
  return uniqueStrings(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    max,
  );
}

export function normalizeTopicTags(raw: unknown, category?: string | null): string[] {
  const parts = typeof raw === "string" ? raw.split(",") : Array.isArray(raw) ? raw : [];
  const seen = new Set<string>();
  const out: string[] = [];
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

export function formatTagLabel(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => (part.length <= 3 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)))
    .join(" ");
}

/**
 * Builds the single-call request payload for Cloudflare Workers AI `@cf/cloudflare/clairic-flash`.
 */
export function buildClairicPostPayload(input: PostAnalysisInput) {
  const cleanTitle = String(input.title ?? "").trim();
  const cleanCategory = String(input.category ?? "").trim();
  const cleanExcerpt = String(input.excerpt ?? "").trim();
  const cleanContent = String(input.content ?? "")
    .trim()
    .slice(0, MAX_STATE_CHARS);

  const state = [
    `Title: ${cleanTitle}`,
    cleanCategory ? `Category: ${cleanCategory}` : null,
    cleanExcerpt ? `Excerpt: ${cleanExcerpt}` : null,
    "",
    cleanContent,
  ]
    .filter((line): line is string => line !== null)
    .join("\n");

  return {
    model: "clairic-flash" as const,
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

export function buildFallbackPostAnalysis(
  input: PostAnalysisInput,
  fallbackReason: string,
): PostAiAnalysis {
  const plain = stripDecorativeEmojis(
    String(input.content ?? "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, " ")
      .replace(/[#*_>`~|]/g, " "),
  );

  return {
    status: "fallback",
    model: CLAIRIC_MODEL_ID,
    analyzed_at: new Date().toISOString(),
    fallback_reason: fallbackReason,
    moderation: {
      is_spam: false,
      blocked: false,
      confidence: 0,
      category: "none",
      flag_reason: null,
    },
    seo: {
      meta_description: clampSeoDescription(input.excerpt || plain, input.title),
      keywords: [],
      faqs: [],
    },
    summary: {
      key_takeaways: [],
      audience_level: "Intermediate",
      reading_minutes: computeReadingMinutes(input.content),
    },
    tech_entities: [],
    topic_tags: normalizeTopicTags("", input.category),
  };
}

interface ClairicRawAnswers {
  is_spam?: { value?: unknown; confidence?: number };
  spam_confidence?: { value?: unknown };
  flag_category?: { value?: unknown };
  flag_reason?: { value?: unknown };
  seo_summary?: { value?: Record<string, unknown> };
  takeaways_and_entities?: { value?: Record<string, unknown> };
  faqs?: { value?: unknown };
}

export interface ClairicRawResult {
  answers?: ClairicRawAnswers;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    passes?: number;
  };
}

export function normalizeClairicResponse(
  rawResult: ClairicRawResult,
  input: PostAnalysisInput,
): PostAiAnalysis {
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

  const rawReason = stripDecorativeEmojis(
    typeof answers.flag_reason?.value === "string" ? answers.flag_reason.value : "",
  );
  const flagReason =
    blocked || isSpam
      ? rawReason ||
        CATEGORY_REASON_MAP[flagCategory] ||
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

  const rawAudience = seoSummary.audience_level;
  const audience: AudienceLevel =
    rawAudience === "Beginner" || rawAudience === "Intermediate" || rawAudience === "Advanced"
      ? rawAudience
      : "Intermediate";

  const rawFaqs = Array.isArray(answers.faqs?.value) ? answers.faqs.value : [];
  const faqs: PostFaqItem[] = [];
  const seenQuestions = new Set<string>();
  for (const item of rawFaqs) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { question?: unknown; answer?: unknown };
    const question = stripDecorativeEmojis(typeof obj.question === "string" ? obj.question : "");
    const answer = stripDecorativeEmojis(typeof obj.answer === "string" ? obj.answer : "");
    if (question.length < 8 || answer.length < 8) continue;
    const qKey = question.toLowerCase();
    if (seenQuestions.has(qKey)) continue;
    seenQuestions.add(qKey);
    faqs.push({ question, answer });
    if (faqs.length >= 4) break;
  }

  const rawMetaDesc =
    typeof seoSummary.meta_description === "string" ? seoSummary.meta_description : "";

  return {
    status: "ok",
    model: CLAIRIC_MODEL_ID,
    analyzed_at: new Date().toISOString(),
    moderation: {
      is_spam: blocked || isSpam,
      blocked,
      confidence,
      category: flagCategory,
      flag_reason: flagReason,
    },
    seo: {
      meta_description: clampSeoDescription(rawMetaDesc || input.excerpt, input.title),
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
      reading_minutes: computeReadingMinutes(input.content),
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

export function buildSupportAppealParams(args: {
  title: string;
  reason: string;
  postId?: string | null;
  slug?: string | null;
}) {
  const refParts = [
    args.postId ? `Reference ID: ${args.postId}` : null,
    args.slug ? `Post path: /post/${args.slug}` : null,
  ].filter(Boolean);

  const subject = `Publish review appeal: ${args.title}`.slice(0, 180);
  const body = [
    "My article was held by automated spam and safety checks before publication and I would like a manual review.",
    "",
    `Article title: ${args.title}`,
    `Flag reason: ${args.reason}`,
    ...refParts,
    "",
    "Additional context for reviewers:",
  ].join("\n");

  return {
    category: "pulse" as const,
    title: subject,
    body: body.slice(0, 4800),
  };
}

export function buildSupportAppealUrl(args: {
  title: string;
  reason: string;
  postId?: string | null;
  slug?: string | null;
}): string {
  const params = buildSupportAppealParams(args);
  const qs = new URLSearchParams({
    category: params.category,
    title: params.title,
    body: params.body,
  });
  return `${SITE_URL}/support/new?${qs.toString()}`;
}

export function buildArticleJsonLd(args: {
  title: string;
  description: string;
  url: string;
  image?: string | null;
  publishedAt?: string | null;
  updatedAt?: string | null;
  authorName?: string | null;
  authorUsername?: string | null;
  categoryName?: string | null;
  keywords?: string[];
  wordCount?: number;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: args.title,
    description: args.description,
    url: args.url,
    ...(args.image ? { image: args.image } : {}),
    ...(args.publishedAt ? { datePublished: args.publishedAt } : {}),
    ...(args.updatedAt ? { dateModified: args.updatedAt } : {}),
    ...(args.authorName
      ? {
          author: {
            "@type": "Person",
            name: args.authorName,
            ...(args.authorUsername ? { url: `${SITE_URL}/u/${args.authorUsername}` } : {}),
          },
        }
      : {}),
    ...(args.categoryName ? { articleSection: args.categoryName } : {}),
    ...(args.keywords && args.keywords.length > 0 ? { keywords: args.keywords.join(", ") } : {}),
    ...(args.wordCount && args.wordCount > 0 ? { wordCount: args.wordCount } : {}),
    publisher: {
      "@type": "Organization",
      name: "Pixelabs.in",
      logo: { "@type": "ImageObject", url: `${SITE_URL}/favicon.svg` },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": args.url },
  };
}

export function buildFaqJsonLd(faqs: PostFaqItem[]) {
  if (!faqs || faqs.length === 0) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}
