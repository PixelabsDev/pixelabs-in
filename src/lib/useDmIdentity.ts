import { useCallback, useEffect, useState } from "react";
import { exportPublicKey, publicKeysMatch, resetIdentity } from "@/lib/e2ee";
import { publishDmPublicKey } from "@/lib/messages-api";
import { supabase } from "@/integrations/supabase/client";
import type { PublicJwk } from "@/lib/messages-api";

const OTHER_DEVICE_ERROR =
  "This account's messaging key belongs to another device. Use the device where messaging was set up; secure key transfer is not currently supported.";

/**
 * Makes sure this device has a messaging keypair and that its public half is
 * published, so other people can encrypt messages that only this device can read.
 */
export function useDmIdentity(accountId: string | null) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // True when this device simply has no key for the account (the key lives on
  // another device). That case is fixable from here, so the UI can offer to set
  // up a fresh key instead of only showing a dead end.
  const [needsDeviceSetup, setNeedsDeviceSetup] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setReady(false);
    setError(null);
    setNeedsDeviceSetup(false);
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
          throw new Error(OTHER_DEVICE_ERROR);
        }
        await publishDmPublicKey(publicKey, accountId);
        if (!cancelled) setReady(true);
      } catch (err) {
        console.error("[useDmIdentity] Failed to publish key:", err);
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Encrypted messaging key setup failed.");
          setNeedsDeviceSetup(err instanceof Error && err.message === OTHER_DEVICE_ERROR);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [accountId, attempt]);

  /**
   * Creates a key for THIS device and publishes its public half, replacing the
   * key that was published from the other device. Messages that were encrypted
   * to the old key cannot be read here, and the other device will not be able to
   * read messages sent after this until it is set up again — the UI asks before
   * calling this.
   */
  const setUpOnThisDevice = useCallback(async () => {
    if (!accountId) throw new Error("Sign in to set up encrypted messaging.");
    await resetIdentity(accountId);
    const publicKey = (await exportPublicKey(accountId, null)) as PublicJwk;
    await publishDmPublicKey(publicKey, accountId);
    setError(null);
    setNeedsDeviceSetup(false);
    setAttempt((n) => n + 1);
  }, [accountId]);

  return { ready, error, needsDeviceSetup, setUpOnThisDevice };
}
