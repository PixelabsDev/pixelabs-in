import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const verifySchema = z.object({
  email: z.string().email(),
  token: z.string().regex(/^\d{6}$/),
});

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
      throw new Error("Invalid or expired code");
    }

    if ((alias.attempt_count ?? 0) >= 5) {
      throw new Error("Too many attempts. Please request a new code.");
    }

    if (alias.short_token !== data.token) {
      await supabase
        .from("auth_otp_aliases")
        .update({ attempt_count: (alias.attempt_count ?? 0) + 1 })
        .eq("id", alias.id);
      throw new Error("Invalid or expired code");
    }

    const { error: verifyError, data: verified } = await supabase.auth.verifyOtp({
      email: normalizedEmail,
      token: alias.full_token,
      type: "email",
    });

    if (verifyError || !verified.session) {
      await supabase
        .from("auth_otp_aliases")
        .update({ attempt_count: (alias.attempt_count ?? 0) + 1 })
        .eq("id", alias.id);
      throw new Error(verifyError?.message ?? "Invalid or expired code");
    }

    await supabase
      .from("auth_otp_aliases")
      .update({ used_at: now })
      .eq("id", alias.id);

    return {
      access_token: verified.session.access_token,
      refresh_token: verified.session.refresh_token,
    };
  });