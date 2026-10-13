import { supabase } from "@/integrations/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getIceServers } from "@/lib/ice.functions";
import type { Json } from "@/integrations/supabase/types";

/** Payload exchanged between the two peers via the call_signals mailbox. */
export type CallSignal =
  | {
      type: "invite";
      from: string;
      callId: string;
      video: boolean;
      name: string;
      avatar: string | null;
    }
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

/** Signals older than this are never replayed (stale calls stay dead). */
const STALE_AFTER_MS = 2 * 60 * 1000;

/**
 * Durable call signalling over the `call_signals` Postgres table.
 *
 * The previous transport (Realtime broadcast) was fire-and-forget: one lost
 * packet left a phone stuck on "Calling…" forever while the other sat on
 * "Connecting…". Signals now live in the database, so a message stays in
 * the mailbox until it is read — nothing can be lost. Delivery =
 * realtime INSERT events plus a 4s polling fallback, and reopening the
 * app replays anything that arrived while it was closed.
 */
export async function sendSignal(peerId: string, signal: CallSignal) {
  const { error } = await supabase.from("call_signals").insert({
    recipient: peerId,
    sender: signal.from,
    call_id: signal.callId,
    kind: signal.type,
    payload: JSON.parse(JSON.stringify(signal)) as Json,
  });
  if (error) throw error;
}

/** Housekeeping: drop signals older than an hour (called on each new call). */
export async function purgeOldCallSignals() {
  await supabase
    .from("call_signals")
    .delete()
    .lt("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
}

/** Subscribe to a user's own signalling mailbox. */
export function subscribeInbox(
  userId: string,
  onSignal: (s: CallSignal) => void | Promise<void>,
): RealtimeChannel {
  let lastId = 0;
  let active = true;
  let draining = false;

  const drain = async () => {
    if (!active || draining) return;
    draining = true;
    try {
      const { data, error } = await supabase
        .from("call_signals")
        .select("id, created_at, payload")
        .eq("recipient", userId)
        .gte("created_at", new Date(Date.now() - STALE_AFTER_MS).toISOString())
        .gt("id", lastId)
        .order("id", { ascending: true })
        .limit(200);
      if (error || !data) return;
      for (const row of data) {
        const signal = row.payload as CallSignal | null;
        if (signal && typeof signal.type === "string") await onSignal(signal);
        lastId = row.id;
      }
    } catch {
      /* transient network error — the next poll will retry */
    } finally {
      draining = false;
    }
  };

  // Keep the mailbox bounded for this user; old calls can never be replayed.
  void purgeOldCallSignals();
  void drain();

  const channel = supabase
    .channel(`call-signals:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "call_signals",
        filter: `recipient=eq.${userId}`,
      },
      () => void drain(),
    )
    .subscribe();

  const poll = window.setInterval(() => void drain(), 4000);

  const unsubscribe = channel.unsubscribe.bind(channel);
  channel.unsubscribe = async () => {
    active = false;
    window.clearInterval(poll);
    return unsubscribe();
  };
  return channel;
}

/**
 * Fallback STUN-only servers used if the server lookup fails.
 * STUN handles NAT traversal on open/normal networks.
 * For strict firewalls, TURN comes from the server function.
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
