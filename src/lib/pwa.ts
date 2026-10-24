/**
 * Service-worker registration wrapper.
 *
 * Production (published site) → `/sw.js`: the generated offline worker, which
 * also importScripts the push handlers.
 * Dev / Lovable preview / iframes → `/push-sw.js`: push handlers only, no
 * offline caching (so previews never serve stale HTML or deleted chunks).
 */

export const OFFLINE_SW_URL = "/sw.js";
export const PUSH_SW_URL = "/push-sw.js";

export function isPreviewHost(hostname: string): boolean {
  return (
    hostname.startsWith("id-preview--") ||
    hostname.startsWith("preview--") ||
    hostname === "lovableproject.com" ||
    hostname.endsWith(".lovableproject.com") ||
    hostname === "lovableproject-dev.com" ||
    hostname.endsWith(".lovableproject-dev.com") ||
    hostname === "beta.lovable.dev" ||
    hostname.endsWith(".beta.lovable.dev")
  );
}

/** True when the full offline worker may run on this origin. */
export function offlineSwAllowed(): boolean {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return false;
  if (!import.meta.env.PROD) return false;
  if (window.self !== window.top) return false;
  if (isPreviewHost(window.location.hostname)) return false;
  if (new URL(window.location.href).searchParams.get("sw") === "off") return false;
  return true;
}

/** The worker URL push notifications should be registered against here. */
export function activeSwUrl(): string {
  return offlineSwAllowed() ? OFFLINE_SW_URL : PUSH_SW_URL;
}

async function unregisterOfflineSw(): Promise<void> {
  const regs = await navigator.serviceWorker.getRegistrations().catch(() => []);
  await Promise.all(
    regs
      .filter((r) => (r.active?.scriptURL ?? r.waiting?.scriptURL ?? "").endsWith(OFFLINE_SW_URL))
      .map((r) => r.unregister().catch(() => undefined)),
  );
}

/** Registers the offline worker in production only; cleans it up everywhere else. */
export async function registerServiceWorker(): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  if (!offlineSwAllowed()) {
    await unregisterOfflineSw();
    return;
  }

  try {
    // Some hosts (e.g. Azure Static Web Apps) don't ship the generated
    // offline worker. Registering a missing script logs a 404 error, so
    // probe it first and fall back to the push-only worker.
    const head = await fetch(OFFLINE_SW_URL, { method: "HEAD", cache: "no-store" }).catch(
      () => null,
    );
    const url = head?.ok ? OFFLINE_SW_URL : PUSH_SW_URL;
    if (url === PUSH_SW_URL) await unregisterOfflineSw();
    await navigator.serviceWorker.register(url, { scope: "/" });
  } catch {
    /* registration failures must never break the app */
  }
}
