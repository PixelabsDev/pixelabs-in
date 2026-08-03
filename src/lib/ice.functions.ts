import { createServerFn } from "@tanstack/react-start";

const STUN: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

/**
 * Public open-relay TURN servers (free tier, shared credentials).
 * Used only when no private TURN credentials are configured via env.
 */
const FALLBACK_TURN: RTCIceServer[] = [
  {
    urls: [
      "turn:openrelay.metered.ca:80",
      "turn:openrelay.metered.ca:443",
      "turn:openrelay.metered.ca:443?transport=tcp",
      "turns:openrelay.metered.ca:443?transport=tcp",
    ],
    username: "openrelayproject",
    credential: "openrelayproject",
  },
];

/**
 * Returns the ICE server list for WebRTC calls.
 * TURN relays keep calls working behind symmetric NAT / CGNAT / strict firewalls
 * where plain STUN hole-punching fails.
 */
export const getIceServers = createServerFn({ method: "GET" }).handler(async () => {
  const urls = process.env["TURN_URLS"];
  const username = process.env["TURN_USERNAME"];
  const credential = process.env["TURN_CREDENTIAL"];

  if (urls && username && credential) {
    const list = urls
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (list.length > 0) {
      return [...STUN, { urls: list, username, credential }] satisfies RTCIceServer[];
    }
  }

  return [...STUN, ...FALLBACK_TURN] satisfies RTCIceServer[];
});
