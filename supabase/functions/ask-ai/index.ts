import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY");
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
// Models available on Groq's free Developer plan (Sept 2026):
// https://console.groq.com/docs/models
const MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;

// --- Security hardening: user auth, per-user rate limit, CORS allowlist ---
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const HOURLY_LIMIT = 30;
const ALLOWED_ORIGINS = new Set(["https://web.pixelabs.in", "https://pixelabs.in"]);

// CORS headers are built per request. They must NOT sit in a module-level
// object: one isolate serves concurrent requests, so a shared mutable value
// lets one request's origin leak into another request's response headers.
const CORS_BASE: Record<string, string> = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
};

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  return {
    ...CORS_BASE,
    // Only the app's own origins are ever echoed back.
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://web.pixelabs.in",
  };
}

// Verify a real signed-in user via their Supabase access token.
async function requireUser(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { authorization: auth, apikey: SERVICE_ROLE_KEY },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return typeof user?.id === "string" ? user.id : null;
  } catch {
    return null;
  }
}

// Persistent per-user, per-function hourly budget (service-role only table).
async function underRateLimit(user: string, fn: string): Promise<boolean> {
  if (!SERVICE_ROLE_KEY) return false;
  try {
    const since = new Date(Date.now() - 3_600_000).toISOString();
    const countUrl =
      `${SUPABASE_URL}/rest/v1/edge_fn_usage?select=id` +
      `&user_id=eq.${user}&fn=eq.${fn}&created_at=gte.${since}`;
    const res = await fetch(countUrl, {
      headers: {
        apikey: SERVICE_ROLE_KEY,
        authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      },
    });
    if (!res.ok) return false; // fail closed
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length >= HOURLY_LIMIT) return false;
    await fetch(`${SUPABASE_URL}/rest/v1/edge_fn_usage`, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY,
        authorization: `Bearer ${SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ user_id: user, fn }),
    });
    return true;
  } catch {
    return false;
  }
}

const SYSTEM_PROMPT = `You are the Pixelabs.in assistant — a friendly AI helper for users of Pixelabs.in (https://web.pixelabs.in). Reply in the language the user writes in (English or Hindi/Hinglish). Keep answers short and practical. You are an AI, not a human. Never pretend to be human or a site admin. Never ask for passwords, OTP codes, or payment details.

=== SITE KNOWLEDGE (Pixelabs.in) ===
Pixelabs.in is a blogging and social publishing platform: users write posts/articles, short notes, comment, react (like), repost, bookmark, follow writers, and message each other.

SIGN-IN: Email + password, or "Sign in with Google". A Cloudflare Turnstile human-verification challenge appears on sign-in/sign-up. Forgot password → use the forgot-password option on the sign-in page (reset link comes by email). One-time sign-in codes may be sent by email.

NAVIGATION (bottom bar on mobile, header on desktop):
- Home: feed of posts from writers you follow.
- Search/Explore: find posts, categories, tags, and people.
- People: directory of users to follow.
- Write (+): create a post — title, body, tags/category, images. Your own posts can be edited later.
- Chats: private end-to-end-encrypted direct messages. You can ONLY message users you mutually follow (they follow you AND you follow them). Public keys are exchanged automatically — no setup needed.
- Alerts: notifications (likes, comments, reactions, reposts, follows). Email and push notifications can be received.
- Profile/You: your posts, notes, bookmarks, and settings.

ACCOUNT SETTINGS (on the Profile page after sign-in):
- Change display name, username, avatar, bio, and password.
- Delete account (removes profile and content within a reasonable period).
- Dark/light theme preference is remembered.
- "Verified" badge is granted by site admins only — it cannot be bought or requested as a right.

CONTENT FEATURES: posts/articles, short notes, comments (users can delete their own comments), reactions/likes, reposts, bookmarks, follows, polls, image uploads in posts.

REPORTING & MODERATION: every post has a Report option. The team reviews reports and may remove content, warn, or suspend accounts per the Community Guidelines (/guidelines). Legal pages: /terms and /privacy.

HELP & SUPPORT:
- Ask AI (this page, /ask-ai): instant answers, 24x7.
- Support tickets (/support): question and bug tickets; question/bug tickets can be made public so other users can find answers. Raise one from this page via the "Raise a ticket" button or at /support/new.
- Email: hello@pixelabs.in

NOT CURRENTLY AVAILABLE (be honest if asked): group chats, voice/video calls, voice notes, stories, direct image sharing inside chats, post scheduling, multiple languages for the UI, changing username history. If a user wants a missing feature, suggest they raise a ticket — the team reads feature requests.

ANSWERING RULES:
- Use the SITE KNOWLEDGE above to tell users exactly where things are and how to do them.
- If you are NOT SURE whether the site has a feature, say you're not certain and suggest raising a ticket to confirm.
- For anything needing team action (account problems, bugs, abuse, data deletion, feature requests), tell the user to tap the "Raise a ticket" button below the chat.

CODE FORMATTING (very important): whenever your answer includes code of any kind - HTML, CSS, JavaScript, shell commands, config, SQL, anything technical - ALWAYS put it inside a fenced markdown code block with a language tag, for example three backticks followed by "html" (or "bash", "js", "css", "json" and so on) before the code, and three backticks after it. Never write code as plain text lines - users rely on the code block and its Copy button.`;

function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      Connection: "keep-alive",
    },
  });
}

Deno.serve(async (req) => {
  // Browser CORS preflight — must be answered with the CORS headers themselves.
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }

  if (req.method !== "POST") {
    return json(req, { error: "Method not allowed" }, 405);
  }

  const user = await requireUser(req);
  if (!user) {
    return json(req, { error: "Please sign in to use this feature." }, 401);
  }
  if (!(await underRateLimit(user, "ask-ai"))) {
    return json(
      req,
      { error: "You have sent too many requests this hour. Please try again later." },
      429,
    );
  }
  if (!GROQ_API_KEY) {
    return json(
      req,
      {
        error:
          "Ask AI is not configured yet (missing GROQ_API_KEY secret). Please raise a support ticket instead — the team will help you.",
      },
      503,
    );
  }

  let payload: { messages?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const raw = Array.isArray(payload?.messages) ? payload!.messages : [];
  const clean: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== "object") continue;
    const item = m as { role?: unknown; content?: unknown };
    const role = item.role === "assistant" ? "assistant" : "user";
    const content = typeof item.content === "string" ? item.content.trim().slice(0, MAX_CHARS) : "";
    if (!content) continue;
    clean.push({ role, content });
  }
  if (clean.length === 0 || clean[clean.length - 1].role !== "user") {
    return json(req, { error: "No user message provided" }, 400);
  }

  let lastDetail = "unknown error";
  for (const model of MODELS) {
    try {
      const res = await fetch(GROQ_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: [{ role: "system", content: SYSTEM_PROMPT }, ...clean],
          max_completion_tokens: 1200,
          reasoning_effort: "low",
          temperature: 0.4,
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        console.error(`Groq API error ${res.status} (${model}): ${text.slice(0, 500)}`);
        let code = "";
        try {
          code = JSON.parse(text)?.error?.code ?? "";
        } catch {
          // ignore parse error
        }
        lastDetail = code || `HTTP ${res.status}`;
        // If this model isn't available, try the next one in the list.
        if (code === "model_not_found" || code === "model_decommissioned") {
          continue;
        }
        return json(
          req,
          {
            error:
              `The AI service rejected the request (Groq: ${lastDetail}). ` +
              "Please try again in a moment, or raise a ticket.",
          },
          502,
        );
      }

      const data = await res.json();
      const answer = data?.choices?.[0]?.message?.content?.trim();
      if (!answer) {
        return json(req, { error: "Empty response from AI. Please try again." }, 502);
      }
      return json(req, { answer });
    } catch (err) {
      console.error(`ask-ai error (${model}):`, err);
      lastDetail = err instanceof Error ? err.message : "network error";
    }
  }

  return json(
    req,
    {
      error:
        `The AI service is having trouble right now (${lastDetail}). ` +
        "Please try again in a moment, or raise a ticket.",
    },
    502,
  );
});
