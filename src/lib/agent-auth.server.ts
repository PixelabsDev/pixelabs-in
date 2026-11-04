import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

function isNewSupabaseApiKey(value: string): boolean {
  return value.startsWith("sb_publishable_") || value.startsWith("sb_secret_");
}

function createSupabaseFetch(supabaseKey: string): typeof fetch {
  return (input, init) => {
    const headers = new Headers(
      typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
    );
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => headers.set(key, value));
    }
    if (
      isNewSupabaseApiKey(supabaseKey) &&
      headers.get("Authorization") === `Bearer ${supabaseKey}`
    ) {
      headers.delete("Authorization");
    }
    headers.set("apikey", supabaseKey);
    return fetch(input, { ...init, headers });
  };
}

export interface AgentAuthResult {
  authenticated: boolean;
  userId?: string;
  authType?: "user_jwt" | "agent_key";
  error?: string;
  supabaseClient?: ReturnType<typeof createClient<Database>>;
}

interface UserApiKeyRow {
  id: string;
  user_id: string;
  revoked_at: string | null;
  expires_at: string | null;
  scopes: string[] | null;
}

/**
 * Validates request credentials against either:
 * 1. Dedicated Agent Secret Key (PIXELABS_AGENT_KEY or AGENT_API_SECRET)
 * 2. Scoped Developer API Key (pxl_live_...) hashed via SHA-256
 * 3. Supabase User JWT Bearer Token (validated cryptographically against Auth/PostgREST)
 */
export async function authenticateAgentRequest(request: Request): Promise<AgentAuthResult> {
  const authHeader = request.headers.get("authorization")?.trim();
  const agentKeyHeader = request.headers.get("x-agent-key")?.trim();

  const agentSecret = process.env.PIXELABS_AGENT_KEY || process.env.AGENT_API_SECRET;
  const configuredAuthorId =
    process.env.PIXELABS_AGENT_AUTHOR_ID || "38919d4a-e848-472b-a6d2-2c121f5fddd4";

  // Check 1: Dedicated Agent Key in header or Bearer
  if (agentSecret) {
    let isAgentMatch = false;
    const { createHash, timingSafeEqual } = await import("node:crypto");

    // Hash both to avoid timing attacks
    const secretHash = createHash("sha256").update(agentSecret).digest();

    if (agentKeyHeader) {
      const headerHash = createHash("sha256").update(agentKeyHeader).digest();
      if (timingSafeEqual(secretHash, headerHash)) {
        isAgentMatch = true;
      }
    }

    if (!isAgentMatch && authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      const tokenHash = createHash("sha256").update(token).digest();
      if (timingSafeEqual(secretHash, tokenHash)) {
        isAgentMatch = true;
      }
    }

    if (isAgentMatch) {
      return {
        authenticated: true,
        userId: configuredAuthorId,
        authType: "agent_key",
      };
    }
  }

  // Check 2: Supabase User JWT or API Key
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      authenticated: false,
      error: "Unauthorized: Missing Authorization header (Bearer token or X-Agent-Key required)",
    };
  }

  const token = authHeader.slice(7).trim();

  const supabaseUrl = process.env.SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return {
      authenticated: false,
      error: "Server configuration error: Supabase backend unavailable",
    };
  }

  // Check 2: Scoped Developer API Key (pxl_live_...) hashed with SHA-256
  if (token.startsWith("pxl_live_")) {
    try {
      const { createHash } = await import("node:crypto");
      const keyHash = createHash("sha256").update(token).digest("hex");
      const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (serviceRoleKey && supabaseUrl) {
        const untypedAdmin = createClient(supabaseUrl, serviceRoleKey, {
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
        });
        const queryRes = (await untypedAdmin
          .from("user_api_keys")
          .select("id, user_id, revoked_at, expires_at, scopes")
          .eq("key_hash", keyHash)
          .maybeSingle()) as { data: UserApiKeyRow | null; error: Error | null };

        const apiKeyRecord = queryRes.data;

        if (!queryRes.error && apiKeyRecord) {
          const isExpired =
            apiKeyRecord.expires_at && new Date(apiKeyRecord.expires_at) < new Date();
          const isRevoked = Boolean(apiKeyRecord.revoked_at);
          if (isExpired || isRevoked) {
            return {
              authenticated: false,
              error: "Unauthorized: Developer API key is expired or revoked",
            };
          }

          // Asynchronously update last_used_at timestamp
          void untypedAdmin
            .from("user_api_keys")
            .update({ last_used_at: new Date().toISOString() })
            .eq("id", apiKeyRecord.id);

          return {
            authenticated: true,
            userId: apiKeyRecord.user_id,
            authType: "agent_key",
          };
        }
      }
    } catch {
      // Fallback
    }

    return {
      authenticated: false,
      error: "Unauthorized: Invalid or unknown API key",
    };
  }

  // Check 3: Supabase User JWT
  if (!token || token.split(".").length !== 3) {
    return {
      authenticated: false,
      error: "Unauthorized: Invalid JWT format or API key prefix",
    };
  }

  const supabaseUserClient = createClient<Database>(supabaseUrl, supabaseKey, {
    global: {
      fetch: createSupabaseFetch(supabaseKey),
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      storage: undefined,
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // Verify JWT claims with JWKS
  const { data: claimsData, error: claimsError } = await supabaseUserClient.auth.getClaims(token);
  if (!claimsError && claimsData?.claims?.sub) {
    return {
      authenticated: true,
      userId: String(claimsData.claims.sub),
      authType: "user_jwt",
      supabaseClient: supabaseUserClient,
    };
  }

  // Fallback verification via PostgREST RPC get_current_uid
  const { data: uid, error: rpcError } = await supabaseUserClient.rpc("get_current_uid");
  if (!rpcError && uid) {
    return {
      authenticated: true,
      userId: String(uid),
      authType: "user_jwt",
      supabaseClient: supabaseUserClient,
    };
  }

  return {
    authenticated: false,
    error: `Unauthorized: Invalid or expired token (${rpcError?.message || claimsError?.message || "unverified"})`,
  };
}
