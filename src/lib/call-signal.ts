import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getIceServers } from "@/lib/ice.functions";

/** Payload exchanged between the two peers over Supabase Realtime broadcast. */
export type CallSignal =
  | { type: "invite"; from: string; callId: string; video: boolean; name: string; avatar: string | null }
  | { type: "offer"; from: string; callId: string; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; from: string; callId: string; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; from: string; callId: string; candidate: RTCIceCandidateInit }
  | { type: "accept"; from: string; callId: string }
  | { type: "decline"; from: string; callId: string }
  | { type: "sas"; from: string; callId: string; result: "verified" | "mismatch" }
  | { type: "sas-code"; from: string; callId: string; code: string }
  | { type: "hangup"; from: string; callId: string }
  /** Callee accepted but never received the offer — caller resends it. */
  | { type: "resync"; from: string; callId: string };

const EVENT = "call";

export function inboxChannelName(userId: string) {
  return `calls:${userId}`;
}

/** Subscribe to a user's own signalling inbox. */
export function subscribeInbox(userId: string, onSignal: (s: CallSignal) => void): RealtimeChannel {
  const channel = supabase.channel(inboxChannelName(userId), { config: { broadcast: { self: false } } });
  channel.on("broadcast", { event: EVENT }, ({ payload }) => onSignal(payload as CallSignal));
  channel.subscribe();
  return channel;
}

const senders = new Map<string, RealtimeChannel>();

/** Send a signal to another user's inbox (send-only channel, cached per peer). */
export async function sendSignal(peerId: string, signal: CallSignal) {
  let channel = senders.get(peerId);
  if (!channel) {
    channel = supabase.channel(inboxChannelName(peerId), { config: { broadcast: { self: false } } });
    senders.set(peerId, channel);
    await new Promise<void>((resolve) => {
      channel!.subscribe((status) => {
        if (status === "SUBSCRIBED") resolve();
      });
      setTimeout(resolve, 4000);
    });
  }
  await channel.send({ type: "broadcast", event: EVENT, payload: signal });
}

/**
 * Fallback STUN-only servers used if the server lookup fails.
 * STUN handles NAT traversal on open/normal networks.
 * For strict firewalls, configure TURN via env vars.
 */
export const ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

let icePromise: Promise<RTCIceServer[]> | null = null;

/**
 * Resolve ICE servers (STUN + optional TURN) once per session.
 * Falls back to STUN-only if the lookup fails, so calls still work on open networks.
 */
export function loadIceServers(): Promise<RTCIceServer[]> {
  const existing = icePromise;
  if (existing) return existing;
  const next = getIceServers()
    .then((servers: RTCIceServer[]) => {
      if (servers?.length) return servers;
      throw new Error("empty ICE server list");
    })
    .catch(() => {
      // A failed lookup is not cached — the next call retries the TURN fetch.
      icePromise = null;
      return ICE_SERVERS;
    });
  icePromise = next;
  return next;
}
