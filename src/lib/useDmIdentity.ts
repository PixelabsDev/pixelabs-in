import { useEffect, useState } from "react";
import { exportPublicKey, publicKeysMatch } from "@/lib/e2ee";
import { publishDmPublicKey } from "@/lib/messages-api";
import { supabase } from "@/integrations/supabase/client";
import type { PublicJwk } from "@/lib/messages-api";

/**
 * Makes sure this device has a messaging keypair and that its public half is
 * published, so other people can encrypt messages that only this device can read.
 */
export function useDmIdentity(accountId: string | null) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setError(null);
    if (!accountId)
      return () => {
        cancelled = true;
      };
    (async () => {
      try {
        const { data: registered, error: lookupError } = await supabase
          .from("dm_public_keys")
          .select("public_key")
          .eq("user_id", accountId)
          .maybeSingle();
        if (lookupError)
          throw new Error(`Could not check your messaging key: ${lookupError.message}`);
        const publicKey = (await exportPublicKey(
          accountId,
          (registered?.public_key as unknown as JsonWebKey | null) ?? null,
        )) as PublicJwk;
        if (
          registered?.public_key &&
          !publicKeysMatch(registered.public_key as JsonWebKey, publicKey)
        ) {
          throw new Error(
            "This account's messaging key belongs to another device. Use the device where messaging was set up; secure key transfer is not currently supported.",
          );
        }
        await publishDmPublicKey(publicKey, accountId);
        if (!cancelled) setReady(true);
      } catch (err) {
        console.error("[useDmIdentity] Failed to publish key:", err);
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Encrypted messaging key setup failed.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  return { ready, error };
}
