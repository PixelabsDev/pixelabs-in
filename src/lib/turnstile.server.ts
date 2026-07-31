import { getRequestHeader } from "@tanstack/react-start/server";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

function clientIp(): string | undefined {
  const forwarded = getRequestHeader("x-forwarded-for");
  return (
    getRequestHeader("cf-connecting-ip") ??
    (forwarded ? forwarded.split(",")[0]?.trim() : undefined) ??
    getRequestHeader("x-real-ip")
  );
}

/**
 * Canonical server-side Turnstile verification. Fails closed: any network
 * error, non-2xx response, non-JSON body, or `success !== true` throws.
 */
export async function verifyTurnstile(token: string | undefined | null): Promise<void> {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) throw new Error("Bot verification is not configured.");
  if (!token) throw new Error("Please complete the bot verification challenge.");

  const ip = clientIp();
  const body = new URLSearchParams({ secret, response: token });
  if (ip) body.set("remoteip", ip);

  let result: { success?: boolean; "error-codes"?: string[] };
  try {
    const r = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    if (!r.ok) throw new Error(`siteverify ${r.status}`);
    result = (await r.json()) as typeof result;
  } catch (err) {
    console.error("turnstile siteverify failed", err);
    throw new Error("Bot verification failed. Please try again.");
  }

  if (result.success !== true) {
    console.warn("turnstile rejected", result["error-codes"]);
    throw new Error("Bot verification failed. Please try again.");
  }
}
