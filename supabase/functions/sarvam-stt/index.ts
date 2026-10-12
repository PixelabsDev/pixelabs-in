import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Speech-to-text proxy: browser audio -> Sarvam Saaras STT -> transcript.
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
  if (!(await underRateLimit(user, "sarvam-stt"))) {
    return json(
      req,
      { error: "You have sent too many requests this hour. Please try again later." },
      429,
    );
  }
  const declaredBytes = Number(req.headers.get("content-length") ?? 0);
  if (declaredBytes > 15 * 1024 * 1024) {
    return json(req, { error: "Audio file is too large (max 15 MB)." }, 413);
  }
  if (!SARVAM_API_KEY) {
    return json(
      req,
      {
        error:
          "Voice input is not configured yet (missing SARVAM_API_KEY secret). Please raise a ticket so the team knows.",
      },
      503,
    );
  }

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return json(req, { error: "No audio file provided" }, 400);
    }

    const forward = new FormData();
    forward.append("file", file, (file as File).name || "speech.webm");
    forward.append("model", "saaras:v3");
    forward.append("language_code", "unknown");

    const res = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": SARVAM_API_KEY },
      body: forward,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const detail = JSON.stringify(data)?.slice(0, 300) ?? "";
      console.error(`sarvam-stt ${res.status}: ${detail}`);
      return json(
        req,
        {
          error: `Speech-to-text failed (${res.status}). Please try again in a moment, or type your question.`,
        },
        502,
      );
    }

    return json(req, {
      transcript: typeof data?.transcript === "string" ? data.transcript : "",
      language_code: data?.language_code ?? null,
    });
  } catch (err) {
    console.error("sarvam-stt error:", err);
    return json(
      req,
      {
        error: `Speech-to-text error: ${err instanceof Error ? err.message : "network error"}`,
      },
      500,
    );
  }
});
