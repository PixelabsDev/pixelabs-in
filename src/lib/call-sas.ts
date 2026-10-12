/**
 * Short Authentication String (SAS) for 1-on-1 calls.
 *
 * WebRTC media is already end-to-end encrypted with DTLS-SRTP. The SAS lets both
 * people confirm out loud that nobody swapped keys in the middle: it is derived
 * from BOTH DTLS certificate fingerprints, so an attacker relaying the call would
 * produce a different code on each side.
 */

/** Emoji alphabet (32 entries → 5 bits per symbol). */
const EMOJI = [
  "🐶",
  "🐱",
  "🦊",
  "🐼",
  "🐨",
  "🦁",
  "🐯",
  "🐮",
  "🐷",
  "🐸",
  "🐵",
  "🦄",
  "🐝",
  "🦋",
  "🌵",
  "🌻",
  "🍎",
  "🍌",
  "🍇",
  "🍒",
  "🌈",
  "⚡",
  "🔥",
  "❄️",
  "⭐",
  "🌙",
  "☂️",
  "🎈",
  "🎸",
  "🚀",
  "⚓",
  "🔑",
] as const;

const WORDS = [
  "amber",
  "anchor",
  "bamboo",
  "beacon",
  "cactus",
  "canyon",
  "cedar",
  "comet",
  "coral",
  "delta",
  "ember",
  "falcon",
  "fossil",
  "garnet",
  "harbor",
  "indigo",
  "ivory",
  "jungle",
  "kernel",
  "lagoon",
  "maple",
  "meteor",
  "nebula",
  "onyx",
  "pebble",
  "quartz",
  "ripple",
  "saffron",
  "tundra",
  "velvet",
  "willow",
  "zenith",
] as const;

/** Pull every DTLS fingerprint out of an SDP blob. */
export function fingerprintsFromSdp(sdp: string | undefined | null): string[] {
  if (!sdp) return [];
  const out = new Set<string>();
  for (const line of sdp.split(/\r?\n/)) {
    const match = /^a=fingerprint:\s*(\S+)\s+(\S+)/i.exec(line.trim());
    if (match) out.add(`${match[1]!.toLowerCase()} ${match[2]!.toUpperCase()}`);
  }
  return [...out];
}

/**
 * Derive the shared safety code. Both fingerprints are sorted before hashing so
 * caller and callee compute the identical value.
 */
export async function computeSas(
  localSdp: string | undefined | null,
  remoteSdp: string | undefined | null,
): Promise<{ emoji: string[]; words: string[]; digits: string } | null> {
  const local = fingerprintsFromSdp(localSdp);
  const remote = fingerprintsFromSdp(remoteSdp);
  if (!local.length || !remote.length) return null;

  const material = [local[0]!, remote[0]!].sort().join("|");
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material)),
  );

  const emoji: string[] = [];
  const words: string[] = [];
  for (let i = 0; i < 4; i += 1) {
    emoji.push(EMOJI[digest[i]! % EMOJI.length]!);
    words.push(WORDS[digest[i + 4]! % WORDS.length]!);
  }
  const digits = String(((digest[8]! << 8) | digest[9]!) % 10000).padStart(4, "0");

  return { emoji, words, digits };
}

export type SasVerification = "pending" | "verified" | "mismatch";
