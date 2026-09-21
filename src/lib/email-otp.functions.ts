import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const verifySchema = z.object({
  email: z.string().email(),
  token: z.string().regex(/^\d{6}$/),
});

// Per-alias lockout: 5 wrong attempts burn the alias. Per-email budget:
// at most 10 total attempts across ALL aliases in the last hour, so
// requesting a fresh code no longer resets the guessing budget.
const MAX_ALIAS_ATTEMPTS = 5;
const MAX_HOURLY_ATTEMPTS = 10;
const BUDGET_WINDOW_MS = 60 * 60 * 1000;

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

function createAdminClient() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error("Backend auth is not configured");
  }

  return createClient(supabaseUrl, serviceKey, {
    global: {
      fetch: createBackendFetch(serviceKey),
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export const verifyEmailOtp = createServerFn({ method: "POST" })
  .inputValidator((data) => verifySchema.parse(data))
  .handler(async ({ data }) => {
    const supabase = createAdminClient();
    const normalizedEmail = data.email.trim().toLowerCase();
    const now = new Date().toISOString();

    // Hourly per-email attempt budget across all aliases (issuing a new
    // code does not reset it — a fresh alias row still draws from the
    // same budget until the hour rolls over).
    const budgetSince = new Date(Date.now() - BUDGET_WINDOW_MS).toISOString();
    const { data: recentAliases } = await supabase
      .from("auth_otp_aliases")
      .select("attempt_count")
      .eq("email", normalizedEmail)
      .gte("created_at", budgetSince);
    const totalAttempts = (recentAliases ?? []).reduce(
      (sum, row) => sum + (row.attempt_count ?? 0),
      0,
    );
    if (totalAttempts >= MAX_HOURLY_ATTEMPTS) {
      throw new Error("Too many attempts. Please try again later.");
    }

    const { data: alias, error: aliasError } = await supabase
      .from("auth_otp_aliases")
      .select("id, short_token, full_token, attempt_count, expires_at")
      .eq("email", normalizedEmail)
      .eq("action_type", "magiclink")
      .is("used_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (aliasError) throw aliasError;

    if (!alias || alias.expires_at <= now) {
      // No alias row exists for this email (the email-webhook alias
      // system is not active), so the code the user received is
      // Supabase's own email OTP token. Fall back to Supabase's native
      // verifyOtp — Supabase enforces its own per-token attempt limits
      // server side (codes are single-use and rate limited).
      const { error: nativeError, data: nativeVerified } = await supabase.auth.verifyOtp({
        email: normalizedEmail,
        token: data.token,
        type: "email",
      });
      if (nativeError || !nativeVerified.session) {
        throw new Error(nativeError?.message ?? "Invalid or expired code");
      }
      return {
        access_token: nativeVerified.session.access_token,
        refresh_token: nativeVerified.session.refresh_token,
      };
    }

    if ((alias.attempt_count ?? 0) >= MAX_ALIAS_ATTEMPTS) {
      throw new Error("Too many attempts. Please request a new code.");
    }

    // Count every attempt with an atomic conditional update (optimistic
    // lock on the value we read). If a concurrent request already bumped
    // the counter, this update matches zero rows and we fail closed —
    // parallel guesses can no longer keep the counter frozen while their
    // token comparison is evaluated.
    const attempts = alias.attempt_count ?? 0;
    let bump = supabase
      .from("auth_otp_aliases")
      .update({ attempt_count: attempts + 1 })
      .eq("id", alias.id);
    if (alias.attempt_count === null || alias.attempt_count === undefined) {
      bump = bump.is("attempt_count", null);
    } else {
      bump = bump.eq("attempt_count", alias.attempt_count);
    }
    const { data: bumped, error: bumpError } = await bump.select("id").maybeSingle();
    if (bumpError) throw bumpError;
    if (!bumped) {
      throw new Error("Too many attempts. Please request a new code.");
    }

    if (alias.short_token !== data.token) {
      throw new Error("Invalid or expired code");
    }

    const { error: verifyError, data: verified } = await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token: alias.full_token,
      type: "email",
    });

    if (verifyError || !verified.session) {
      throw new Error(verifyError?.message ?? "Invalid or expired code");
    }

    // Consume: delete the verified alias row (it holds live Supabase OTP
    // token material) and mark any other still-unused aliases for this
    // email as spent so they cannot be replayed.
    await supabase.from("auth_otp_aliases").delete().eq("id", alias.id);
    await supabase
      .from("auth_otp_aliases")
      .update({ used_at: now })
      .eq("email", normalizedEmail)
      .is("used_at", null);

    return {
      access_token: verified.session.access_token,
      refresh_token: verified.session.refresh_token,
    };
  });
