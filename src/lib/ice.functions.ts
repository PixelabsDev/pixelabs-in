import { createServerFn } from "@tanstack/react-start";

const STUN: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

/**
 * Returns the ICE server list for WebRTC calls.
 * STUN handles NAT traversal for most networks.
 * Add TURN servers via env vars (TURN_URLS, TURN_USERNAME, TURN_CREDENTIAL)
 * when calls need to work behind strict firewalls / CGNAT.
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

  return [...STUN] satisfies RTCIceServer[];
});
