import { createServerFn } from "@tanstack/react-start";
import { TURN_API_TOKEN, TURN_TOKEN_ID } from "./turn-secret";

const STUN: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

/**
 * Cloudflare Realtime TURN issues short-lived credentials: POST
 * https://rtc.live.cloudflare.com/v1/turn/keys/<token-id> with the API
 * token returns an iceServers list (urls + username + credential) valid
 * for the requested ttl. Credentials are cached in memory for an hour so
 * normal page loads / calls do not hit the Cloudflare API every time.
 */
interface TurnIceServersResponse {
  iceServers?: RTCIceServer[];
}

let turnCache: { servers: RTCIceServer[]; expiresAt: number } | null = null;

async function fetchCloudflareTurnIceServers(
  tokenId: string,
  apiToken: string,
): Promise<RTCIceServer[]> {
  if (turnCache && turnCache.expiresAt > Date.now()) {
    return turnCache.servers;
  }
  const res = await fetch(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(tokenId)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl: 86400 }),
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
  turnCache = { servers, expiresAt: Date.now() + 60 * 60 * 1000 };
  return servers;
}

/**
 * Returns the ICE server list for WebRTC calls.
 * STUN handles NAT traversal for most networks; TURN relays traffic when a
 * direct path is blocked (CGNAT / strict firewalls — common on mobile
 * networks). TURN credentials come from the build-time injected
 * src/lib/turn-secret.ts (GitHub Secrets) with runtime env override.
 */
export const getIceServers = createServerFn({ method: "GET" }).handler(async () => {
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
