import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Speech-to-text proxy: browser audio -> Sarvam Saaras STT -> transcript.
// The SARVAM_API_KEY secret must be set in the Supabase dashboard
// (Edge Functions -> Secrets -> SARVAM_API_KEY).
const SARVAM_API_KEY = Deno.env.get("SARVAM_API_KEY");

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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
          "Voice input is not configured yet (missing SARVAM_API_KEY secret). Please raise a ticket so the team knows.",
      },
      503,
    );
  }

  try {
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return json({ error: "No audio file provided" }, 400);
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
        {
          error:
            `Speech-to-text failed (${res.status}). Please try again in a moment, or type your question.`,
        },
        502,
      );
    }

    return json({
      transcript: typeof data?.transcript === "string" ? data.transcript : "",
      language_code: data?.language_code ?? null,
    });
  } catch (err) {
    console.error("sarvam-stt error:", err);
    return json(
      {
        error: `Speech-to-text error: ${
          err instanceof Error ? err.message : "network error"
        }`,
      },
      500,
    );
  }
});
