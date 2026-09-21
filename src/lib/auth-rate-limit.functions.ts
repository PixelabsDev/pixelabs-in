import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { bumpRateLimit, clientIp } from "./server-rate-limit.server";

const schema = z.object({
  email: z.string().email(),
  action: z.enum(["otp", "reset"]),
  turnstileToken: z.string().min(1).max(4096).optional(),
});

// Limits: at most 1 request per 30 seconds, 5 per hour per email+action.
const SHORT_WINDOW_SECONDS = 30;
const LONG_WINDOW_SECONDS = 60 * 60;
const LONG_WINDOW_MAX = 5;

function createBackendFetch(apiKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (apiKey.startsWith("sb_secret_") && headers.get("Authorization") === `Bearer ${apiKey}`) {
      headers.delete("Authorization");
    }
    headers.set("apikey", apiKey);
    return fetch(input, { ...init, headers });
  };
}

function adminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Backend not configured");
  return createClient(url, key, {
    global: { fetch: createBackendFetch(key) },
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

export const checkAuthRateLimit = createServerFn({ method: "POST" })
  .inputValidator((data) => schema.parse(data))
  .handler(async ({ data }) => {
    // Turnstile verification is handled by Supabase Auth (captchaToken option).
    // Do NOT verify the token here — Cloudflare tokens can only be verified once,
    // and verifying here would consume it, causing Supabase to reject with
    // 'captcha_failed: timeout-or-duplicate'.
    const supabase = adminClient();

    // Per-IP budget across all emails (M3): without this, anyone can call
    // this server function directly ~5 times to lock an arbitrary victim
    // email out for an hour. 30 calls/IP/hour caps the damage while
    // leaving normal sign-in flows untouched.
    const ip = clientIp();
    if (ip) {
      const overIpLimit = await bumpRateLimit("auth-check", ip, 30, 3600);
      if (overIpLimit) {
        throw new Error("Too many requests. Please try again later.");
      }
    }

    const email = data.email.trim().toLowerCase();
    const now = Date.now();
    const shortSince = new Date(now - SHORT_WINDOW_SECONDS * 1000).toISOString();
    const longSince = new Date(now - LONG_WINDOW_SECONDS * 1000).toISOString();

    const { data: recent, error } = await supabase
      .from("auth_request_log")
      .select("created_at")
      .eq("email", email)
      .eq("action", data.action)
      .gte("created_at", longSince)
      .order("created_at", { ascending: false });

    if (error) throw error;

    const rows = recent ?? [];
    const lastTs = rows[0]?.created_at;
    if (lastTs && lastTs >= shortSince) {
      const waitMs = SHORT_WINDOW_SECONDS * 1000 - (now - new Date(lastTs).getTime());
      const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
      throw new Error(`Please wait ${waitSec}s before requesting another code.`);
    }
    if (rows.length >= LONG_WINDOW_MAX) {
      throw new Error("Too many requests. Please try again in an hour.");
    }

    const { error: insertErr } = await supabase.from("auth_request_log").insert({
      email,
      action: data.action,
    });
    if (insertErr) throw insertErr;

    return { ok: true };
  });
