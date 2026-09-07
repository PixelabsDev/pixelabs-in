import { useEffect, useState } from "react";
import { exportPublicKey } from "@/lib/e2ee";
import { publishDmPublicKey } from "@/lib/messages.client";
import type { PublicJwk } from "@/lib/messages.client";

/**
 * Makes sure this device has a messaging keypair and that its public half is
 * published, so other people can encrypt messages that only this device can read.
 */
export function useDmIdentity() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const publicKey = (await exportPublicKey()) as PublicJwk;
        await publishDmPublicKey(publicKey);
      } catch (err) {
        console.error("[useDmIdentity] Failed to publish key:", err);
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return ready;
}
