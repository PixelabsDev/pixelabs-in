import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TURN_API_TOKEN, TURN_TOKEN_ID } from "./turn-secret.server";

const STUN: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

/**
 * Cloudflare Realtime TURN issues short-lived credentials: POST
 * https://rtc.live.cloudflare.com/v1/turn/keys/<token-id> with the API
 * token returns an iceServers list (urls + username + credential) valid
 * for the requested ttl. Credentials are minted per request (no shared
 * cross-user cache) and capped at 4 hours.
 */
interface TurnIceServersResponse {
  iceServers?: RTCIceServer[];
}

async function fetchCloudflareTurnIceServers(
  tokenId: string,
  apiToken: string,
): Promise<RTCIceServer[]> {
  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: 14400 }),
    },
  );
  if (!res.ok) {
    throw new Error(`Cloudflare TURN request failed with status ${res.status}`);
  }
  const data = (await res.json()) as TurnIceServersResponse;
  const servers = data.iceServers ?? [];
  if (servers.length === 0) {
    throw new Error("Cloudflare TURN response contained no iceServers");
  }
  return servers;
}

/**
 * Returns the ICE server list for WebRTC calls. Requires a signed-in
 * session — anonymous callers cannot mint TURN relay credentials. STUN
 * handles NAT traversal for most networks; TURN relays traffic when a
 * direct path is blocked (CGNAT / strict firewalls — common on mobile
 * networks). TURN credentials come from the build-time injected
 * src/lib/turn-secret.server.ts (GitHub Secrets) with runtime env override.
 */
export const getIceServers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const tokenId = process.env["TURN_TOKEN_ID"] || TURN_TOKEN_ID;
    const apiToken = process.env["TURN_API_TOKEN"] || TURN_API_TOKEN;

    if (tokenId && apiToken) {
      try {
        const turnServers = await fetchCloudflareTurnIceServers(tokenId, apiToken);
        return [...STUN, ...turnServers] satisfies RTCIceServer[];
      } catch (err) {
        console.error("Failed to fetch Cloudflare TURN credentials:", err);
      }
    }

    return [...STUN] satisfies RTCIceServer[];
  });
