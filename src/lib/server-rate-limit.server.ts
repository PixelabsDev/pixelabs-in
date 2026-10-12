import { createClient } from "@supabase/supabase-js";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { Database } from "@/integrations/supabase/types";

/**
 * Server-side rate limiting shared by TanStack server functions
 * (code review M3 / M4 / M7). Each call records one event in
 * `server_rate_log` and reports whether the caller is over the limit
 * for the given window. The insert happens BEFORE the count, so parallel
 * requests cannot bypass the limit, and errors fail CLOSED (treated as
 * over the limit) per the project's security policy.
 */

export function clientIp(): string | null {
  const fwd = getRequestHeader("x-forwarded-for");
  return (
    getRequestHeader("cf-connecting-ip") ??
    (fwd ? fwd.split(",")[0]?.trim() || null : null) ??
    getRequestHeader("x-real-ip") ??
    null
  );
}

let cachedAdmin: ReturnType<typeof createClient<Database>> | null = null;

function adminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Backend not configured");
  cachedAdmin ??= createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
  return cachedAdmin;
}

/**
 * Records one event for (bucket, key) and returns true when the key is
 * OVER the limit within the window. Callers decide whether to throw
 * (user-facing limits) or silently skip (best-effort telemetry).
 */
export async function bumpRateLimit(
  bucket: string,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const supabase = adminClient();
  const safeKey = key.slice(0, 200);

  const { error: insertError } = await supabase
    .from("server_rate_log")
    .insert({ bucket, key: safeKey });
  if (insertError) return true; // fail closed

  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const { count, error: countError } = await supabase
    .from("server_rate_log")
    .select("id", { count: "exact", head: true })
    .eq("bucket", bucket)
    .eq("key", safeKey)
    .gte("created_at", since);
  if (countError) return true; // fail closed

  return (count ?? 0) > limit;
}
