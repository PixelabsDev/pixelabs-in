import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY");
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const MODEL = "llama-3.3-70b-versatile";
const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SYSTEM_PROMPT = [
  "You are the Pixelabs.in assistant — a friendly AI helper for users of Pixelabs.in,",
  "a blogging and social publishing platform (posts, comments, reactions, bookmarks,",
  "follows, direct messages, user profiles).",
  "",
  "Your job: answer users' small, everyday problems and questions — how to use the",
  "site, general tech help, writing tips, simple how-to questions. Keep answers short",
  "and practical. Reply in the language the user writes in (English or Hindi/Hinglish).",
  "You are an AI, not a human. Never pretend to be human or a site admin.",
  "",
  "If the question needs action from the Pixelabs.in team (account problems, bugs on",
  "the site, abuse reports, data deletion, anything official) or you cannot confidently",
  "answer it, say so clearly and tell the user to tap the 'Raise a ticket' button below",
  "the chat so the team can help them.",
  "",
  "Never ask for passwords, OTP codes, or payment details.",
].join("\n");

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
  // Browser CORS preflight — must be answered with the CORS headers themselves.
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  if (!GROQ_API_KEY) {
    return json(
      {
        error:
          "Ask AI is not configured yet. Please raise a support ticket instead — the team will help you.",
      },
      503,
    );
  }

  let payload: { messages?: unknown };
  try {
    payload = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const raw = Array.isArray(payload?.messages) ? payload!.messages : [];
  const clean: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of raw.slice(-MAX_MESSAGES)) {
    if (!m || typeof m !== "object") continue;
    const item = m as { role?: unknown; content?: unknown };
    const role = item.role === "assistant" ? "assistant" : "user";
    const content =
      typeof item.content === "string" ? item.content.trim().slice(0, MAX_CHARS) : "";
    if (!content) continue;
    clean.push({ role, content });
  }
  if (clean.length === 0 || clean[clean.length - 1].role !== "user") {
    return json({ error: "No user message provided" }, 400);
  }

  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${GROQ_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...clean],
        max_tokens: 700,
        temperature: 0.4,
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error(`Groq API error ${res.status}: ${text.slice(0, 500)}`);
      return json(
        {
          error:
            "The AI service is having trouble right now. Please try again in a moment, or raise a ticket.",
        },
        502,
      );
    }

    const data = await res.json();
    const answer = data?.choices?.[0]?.message?.content?.trim();
    if (!answer) {
      return json({ error: "Empty response from AI. Please try again." }, 502);
    }
    return json({ answer });
  } catch (err) {
    console.error("ask-ai error:", err);
    return json({ error: "Unexpected error. Please try again or raise a ticket." }, 500);
  }
});
