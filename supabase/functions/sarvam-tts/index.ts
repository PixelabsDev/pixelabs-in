import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Text-to-speech proxy: reply text -> Sarvam Bulbul v3 -> base64 WAV audio.
// The SARVAM_API_KEY secret must be set in the Supabase dashboard
// (Edge Functions -> Secrets -> SARVAM_API_KEY).
const SARVAM_API_KEY = Deno.env.get("SARVAM_API_KEY");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_CHARS = 2400; // bulbul:v3 limit is 2500

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json; charset=utf-8",
      "Connection": "keep-alive",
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
    return new Response("ok", { headers: CORS });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  if (!SARVAM_API_KEY) {
    return json(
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
    return json({ error: "Invalid JSON body" }, 400);
  }

  const text = typeof payload?.text === "string" ? payload.text.trim() : "";
  if (!text) {
    return json({ error: "No text provided" }, 400);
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
        {
          error:
            `Text-to-speech failed (${res.status}). You can still read the reply as text.`,
        },
        502,
      );
    }

    return json({ audio: data.audios[0], language_code: language });
  } catch (err) {
    console.error("sarvam-tts error:", err);
    return json(
      {
        error: `Text-to-speech error: ${
          err instanceof Error ? err.message : "network error"
        }`,
      },
      500,
    );
  }
});
