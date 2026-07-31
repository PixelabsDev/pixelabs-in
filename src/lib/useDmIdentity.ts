import { useEffect, useState } from "react";
import { exportPublicKey } from "@/lib/e2ee";
import { publishDmPublicKey } from "@/lib/messages.functions";
import type { PublicJwk } from "@/lib/messages.functions";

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
        await publishDmPublicKey({ data: { publicKey } });
      } catch {
        // key publishing is retried on the next visit
      }
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return ready;
}
