import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Text-to-speech proxy: reply text -> Groq Orpheus -> base64 WAV audio chunks.
const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY");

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

const MAX_CHARS = 2000;
const CHUNK_CHARS = 200; // Orpheus currently accepts at most 200 characters per request.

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

function splitText(text: string): string[] {
  const chunks: string[] = [];
  let remaining = text;
  while (remaining.length > CHUNK_CHARS) {
    let end = remaining.lastIndexOf(" ", CHUNK_CHARS);
    if (end < CHUNK_CHARS / 2) end = CHUNK_CHARS;
    chunks.push(remaining.slice(0, end).trim());
    remaining = remaining.slice(end).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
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
  if (!(await underRateLimit(user, "groq-tts"))) {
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
          "Voice replies are not configured yet (missing GROQ_API_KEY secret). Please raise a ticket so the team knows.",
      },
      503,
    );
  }

  let payload: { text?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json(req, { error: "Invalid JSON body" }, 400);
  }

  const text = typeof payload?.text === "string" ? payload.text.trim() : "";
  if (!text) {
    return json(req, { error: "No text provided" }, 400);
  }

  try {
    const audios: string[] = [];
    for (const chunk of splitText(text.slice(0, MAX_CHARS))) {
      const res = await fetch("https://api.groq.com/openai/v1/audio/speech", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${GROQ_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: "canopylabs/orpheus-v1-english",
          input: chunk,
          voice: "austin",
          response_format: "wav",
        }),
      });
      if (!res.ok) {
        const responseText = await res.text();
        const detail = responseText.slice(0, 300);
        console.error(`groq-tts ${res.status}: ${detail}`);
        let errorCode = "";
        try {
          errorCode = JSON.parse(responseText)?.error?.code ?? "";
        } catch {
          // Keep the generic provider error when Groq does not return JSON.
        }
        if (errorCode === "model_terms_required") {
          return json(
            req,
            {
              error:
                "The Groq organization admin must accept the Orpheus voice model terms first: " +
                "https://console.groq.com/playground?model=canopylabs%2Forpheus-v1-english",
            },
            403,
          );
        }
        return json(req, { error: `Text-to-speech failed (${res.status}). You can still read the reply as text.` }, 502);
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      audios.push(btoa(binary));
    }
    return json(req, { audios, format: "wav" });
  } catch (err) {
    console.error("groq-tts error:", err);
    return json(
      req,
      {
        error: `Text-to-speech error: ${err instanceof Error ? err.message : "network error"}`,
      },
      500,
    );
  }
});
