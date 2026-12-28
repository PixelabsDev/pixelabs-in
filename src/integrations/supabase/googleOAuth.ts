import { supabase } from "./client";

const preview = import.meta.env.VITE_OAUTH_TEST === "true";
const app = preview ? "https://auth-test.pixelabs.in" : "https://web.pixelabs.in";
const endpoint = (preview ? app : "https://auth.pixelabs.in") + "/oauth/google";
const pendingKey = "pixelabs.google-oauth.pending";
const expiryMs = 10 * 60 * 1000;

export function returnPath(value: unknown, origin: string): string | null {
  if (typeof value !== "string" || (!value.startsWith("/") && !value.startsWith(origin + "/")))
    return null;
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || url.username || url.password || url.pathname.startsWith("//"))
      return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

function post(path: string, body: object) {
  return fetch(endpoint + path, {
    method: "POST",
    credentials: "include",
    mode: "cors",
    cache: "no-store",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function startBrandedGoogle(next: string | null): Promise<boolean> {
  const mode = new URL(location.href).searchParams.get("google");
  if (location.origin !== app || mode === "legacy") return false;
  try {
    const nonce = hex(crypto.getRandomValues(new Uint8Array(32)));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));
    const response = await post("", {
      nonce: hex(new Uint8Array(digest)),
      preview: mode === "preview",
    });
    if (!response.ok) throw new Error();
    const { url, state } = await response.json();
    const consent = new URL(url);
    if (
      consent.origin !== "https://accounts.google.com" ||
      consent.pathname !== "/o/oauth2/v2/auth" ||
      !/^[\w-]{43}$/.test(state) ||
      consent.searchParams.get("state") !== state
    )
      throw new Error();
    sessionStorage.setItem(
      pendingKey,
      JSON.stringify({ state, nonce, next, expires: Date.now() + expiryMs }),
    );
    location.assign(consent.href);
    return true;
  } catch {
    if (mode === "preview")
      throw new Error(
        "The branded Google preview is unavailable. Open /auth?google=legacy to use the existing login.",
      );
    return false;
  }
}

export async function finishBrandedGoogle(): Promise<void> {
  const params = new URL(location.href).searchParams;
  const login = new URL("/auth", app);
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) ?? "null");
    if (!pending || pending.state !== params.get("google_state") || Date.now() >= pending.expires)
      throw new Error();
    sessionStorage.removeItem(pendingKey);
    const next = returnPath(pending.next, app);
    if (next) login.searchParams.set("redirect", next);
    if (params.has("google_error")) throw new Error();
    const response = await post("/complete", { state: pending.state });
    if (!response.ok) throw new Error();
    const { id_token } = await response.json();
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "google",
      token: id_token,
      nonce: pending.nonce,
    });
    if (error || !data.session) throw new Error();
  } catch {
    login.searchParams.set("google", preview ? "preview" : "legacy");
    login.searchParams.set("google_error", "1");
  }
  // The existing login page validates the session and handles role-aware navigation.
  location.replace(login.href);
}
