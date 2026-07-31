import { createHmac, timingSafeEqual } from "crypto";

const API = "https://api.razorpay.com/v1";

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    throw new Error("Razorpay is not configured yet (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET missing).");
  }
  return { keyId, keySecret };
}

export function razorpayKeyId() {
  return credentials().keyId;
}

export function razorpayPlanId() {
  const planId = process.env.RAZORPAY_PLAN_ID;
  if (!planId) throw new Error("RAZORPAY_PLAN_ID is not configured.");
  return planId;
}

async function razorpayFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { keyId, keySecret } = credentials();
  const auth = Buffer.from(`${keyId}:${keySecret}`).toString("base64");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    console.error(`Razorpay request failed [${res.status}] ${path}: ${text}`);
    throw new Error(`Razorpay request failed [${res.status}]`);
  }
  return JSON.parse(text) as T;
}

export type RazorpaySubscription = {
  id: string;
  status: string;
  plan_id: string;
  current_end: number | null;
  short_url?: string;
};

export function createRemoteSubscription(input: { notes?: Record<string, string>; email?: string }) {
  return razorpayFetch<RazorpaySubscription>("/subscriptions", {
    method: "POST",
    body: JSON.stringify({
      plan_id: razorpayPlanId(),
      total_count: 120, // 10 years of monthly cycles
      quantity: 1,
      customer_notify: 1,
      notes: input.notes ?? {},
    }),
  });
}

export function fetchRemoteSubscription(id: string) {
  return razorpayFetch<RazorpaySubscription>(`/subscriptions/${id}`);
}

export function cancelRemoteSubscription(id: string, atCycleEnd = true) {
  return razorpayFetch<RazorpaySubscription>(`/subscriptions/${id}/cancel`, {
    method: "POST",
    body: JSON.stringify({ cancel_at_cycle_end: atCycleEnd ? 1 : 0 }),
  });
}

/** Verifies the `x-razorpay-signature` HMAC over the raw webhook body. */
export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
