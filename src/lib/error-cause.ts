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
  /** Shown where the retry countdown would be, for causes that do not retry.
   *  Without it that reserved space renders empty and looks like a mistake. */
  note?: string;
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
    note: "We don't reload on our own — that could interrupt what you're typing.",
  },
  session: {
    title: "Your session expired",
    body: "You've been signed out, usually because the session was refreshed elsewhere. Signing in again picks up where you left off.",
    autoRetry: false,
    retryLabel: "Sign in again",
    note: "Nothing retries automatically — signing in is your call.",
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
  /failed to fetch|networkerror|network request failed|load failed|econnrefused|econnreset|bad gateway|service unavailable|gateway timeout|web server is down|cloudflare|origin is unreachable|\b5\d{2}\b|timed? ?out|unexpected token .?<?|<!doctype html|<html/i;

/**
 * Errors do not always arrive as real Error instances. TanStack's boundary can
 * hand over a plain object (serialised for SSR), or one whose message lives on
 * `cause`. The first version only read `instanceof Error`, so a genuine
 * "TypeError: Failed to fetch" arrived as an empty string and was classified
 * "unknown" — the user hit exactly that on staging.
 */
function messageOf(error: unknown, depth = 0): string {
  if (depth > 3) return "";
  if (typeof error === "string") return error;
  if (typeof error === "number" || typeof error === "boolean") return String(error);
  if (!error || typeof error !== "object") return "";

  const e = error as { name?: unknown; message?: unknown; cause?: unknown; error?: unknown };
  const parts: string[] = [];
  if (typeof e.name === "string") parts.push(e.name);
  if (typeof e.message === "string") parts.push(e.message);
  if (typeof e.error === "string") parts.push(e.error);
  if (e.cause) parts.push(messageOf(e.cause, depth + 1));

  // Last resort: a plain object with no message field still deserves a look.
  if (parts.length === 0) {
    try {
      parts.push(String(error));
    } catch {
      return "";
    }
  }
  return parts.join(" ");
}

/**
 * Order matters: an offline device produces "Failed to fetch" too, so the
 * offline check has to win before we blame the server.
 */
export function classifyError(error: unknown): ErrorCause {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return "offline";

  const message = messageOf(error);

  if (STALE_BUILD.test(message)) return "stale-build";
  if (SESSION.test(message)) return "session";
  if (SERVER.test(message)) return "server";
  return "unknown";
}

function extractMeaningfulMessage(raw: string): string {
  if (!/<!doctype html|<html/i.test(raw)) return raw;
  const title = (raw.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1];
  const h1 = (raw.match(/<h1[^>]*>([^<]+)<\/h1>/i) || [])[1];
  if (title && h1 && !title.toLowerCase().includes(h1.toLowerCase())) {
    return `${title.trim()} — ${h1.trim()}`;
  }
  if (title) return title.trim();
  if (h1) return h1.trim();
  const textOnly = raw
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return textOnly || "HTML error response";
}

/**
 * A single short line for display and clipboard. Some failures carry an entire
 * HTML error page as the message — Supabase behind Cloudflare returns one when
 * the origin is down — and pasting raw markup or boilerplate comments into
 * "Copy details" is useless. Extract meaningful title/heading, collapse whitespace
 * and cap the length.
 */
export function describeError(error: unknown, maxLength = 240): string {
  const extracted = extractMeaningfulMessage(messageOf(error));
  const raw = extracted.replace(/\s+/g, " ").trim();
  if (!raw) return "unknown error";
  if (raw.length <= maxLength) return raw;
  return `${raw.slice(0, maxLength - 1)}…`;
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
