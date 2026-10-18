import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Text-to-speech proxy: reply text -> Sarvam Bulbul v3 -> base64 WAV audio.
// The SARVAM_API_KEY secret must be set in the Supabase dashboard
// (Edge Functions -> Secrets -> SARVAM_API_KEY).
const SARVAM_API_KEY = Deno.env.get("SARVAM_API_KEY");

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

const MAX_CHARS = 2400; // bulbul:v3 limit is 2500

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

// Pick a Bulbul language from the script of the reply text (default en-IN).
function detectLanguage(text: string): string {
  if (/[\u0900-\u097F]/.test(text)) return "hi-IN"; // Devanagari
  if (/[\u0980-\u09FF]/.test(text)) return "bn-IN"; // Bengali
  if (/[\u0A00-\u0A7F]/.test(text)) return "pa-IN"; // Gurmukhi
  if (/[\u0A80-\u0AFF]/.test(text)) return "gu-IN"; // Gujarati
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta-IN"; // Tamil
  if (/[\u0C00-\u0C7F]/.test(text)) return "te-IN"; // Telugu
  if (/[\u0C80-\u0CFF]/.test(text)) return "kn-IN"; // Kannada
  if (/[\u0D00-\u0D7F]/.test(text)) return "ml-IN"; // Malayalam
  return "en-IN";
}

Deno.serve(async (req) => {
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
  if (!(await underRateLimit(user, "sarvam-tts"))) {
    return json(
      req,
      { error: "You have sent too many requests this hour. Please try again later." },
      429,
    );
  }
  if (!SARVAM_API_KEY) {
    return json(
      req,
      {
        error:
          "Voice replies are not configured yet (missing SARVAM_API_KEY secret). Please raise a ticket so the team knows.",
      },
      503,
    );
  }

  let payload: { text?: unknown; language_code?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const text = typeof payload?.text === "string" ? payload.text.trim() : "";
  if (!text) {
    return json(req, { error: "No text provided" }, 400);
  }

  const language =
    typeof payload?.language_code === "string" && payload.language_code
      ? payload.language_code
      : detectLanguage(text);

  try {
    const res = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      headers: {
        "api-subscription-key": SARVAM_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        text: text.slice(0, MAX_CHARS),
        target_language_code: language,
        speaker: "shubh",
        model: "bulbul:v3",
        pace: 1.0,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(data?.audios) || !data.audios[0]) {
      const detail = JSON.stringify(data)?.slice(0, 300) ?? "";
      console.error(`sarvam-tts ${res.status}: ${detail}`);
      return json(
        req,
        {
          error: `Text-to-speech failed (${res.status}). You can still read the reply as text.`,
        },
        502,
      );
    }

    return json(req, { audio: data.audios[0], language_code: language });
  } catch (err) {
    console.error("sarvam-tts error:", err);
    return json(
      req,
      {
        error: `Text-to-speech error: ${err instanceof Error ? err.message : "network error"}`,
      },
      500,
    );
  }
});
