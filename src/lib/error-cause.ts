/**
 * One place that decides what actually went wrong, so the error UI can say
 * something true instead of the same sentence for every failure.
 *
 * The previous version showed "Something went wrong on our end" for all of:
 * an offline phone, a Supabase restart, a stale chunk after a deploy, and a
 * real render bug. Half the time that advice was wrong, which is why it read
 * like the browser was at fault.
 */
export type ErrorCause = "offline" | "server" | "stale-build" | "session" | "unknown";

export type ErrorCopy = {
  title: string;
  body: string;
  /** True when waiting and retrying is the sensible advice. */
  autoRetry: boolean;
  retryLabel: string;
};

export const ERROR_COPY: Record<ErrorCause, ErrorCopy> = {
  offline: {
    title: "You're offline",
    body: "Your device has lost its connection, so nothing could load. Your account is fine. We'll reconnect the moment the network is back.",
    autoRetry: true,
    retryLabel: "Retry now",
  },
  server: {
    title: "Our servers aren't responding",
    body: "This one is on us, not your browser. We're retrying automatically. If it keeps happening, quote the reference below and we can trace it.",
    autoRetry: true,
    retryLabel: "Retry now",
  },
  "stale-build": {
    title: "A newer version is available",
    body: "The site was updated while this tab was open, so the old files no longer exist. Reloading picks up the current version.",
    autoRetry: false,
    retryLabel: "Reload",
  },
  session: {
    title: "Your session expired",
    body: "You've been signed out, usually because the session was refreshed elsewhere. Signing in again picks up where you left off.",
    autoRetry: false,
    retryLabel: "Sign in again",
  },
  unknown: {
    title: "This page didn't load",
    body: "Something went wrong while rendering this page. Retrying usually clears it, and the reference below lets us find the cause.",
    autoRetry: true,
    retryLabel: "Try again",
  },
};

const STALE_BUILD =
  /failed to fetch dynamically imported module|importing a module script failed|chunkloaderror|loading chunk|unable to preload/i;
const SESSION =
  /\b401\b|\b403\b|jwt|refresh token|not authenticated|session (expired|missing)|invalid claim/i;
const SERVER =
  /failed to fetch|networkerror|network request failed|load failed|econnrefused|econnreset|bad gateway|service unavailable|gateway timeout|\b50[0234]\b|timed? ?out/i;

/**
 * Order matters: an offline device produces "Failed to fetch" too, so the
 * offline check has to win before we blame the server.
 */
export function classifyError(error: unknown): ErrorCause {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";

  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "string"
        ? error
        : "";

  if (STALE_BUILD.test(message)) return "stale-build";
  if (SESSION.test(message)) return "session";
  if (SERVER.test(message)) return "server";
  return "unknown";
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Short, human-quotable id. Timestamp first so it sorts, random tail so two
 * errors in the same second don't collide. Logged server-side with the same
 * string, so "quote the reference" is actually actionable.
 */
export function makeReference(now: number = Date.now()): string {
  const stamp = now.toString(36).toUpperCase().slice(-5);
  let tail = "";
  for (let i = 0; i < 3; i += 1) {
    tail += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  }
  return `PXL-${stamp}${tail}`;
}
