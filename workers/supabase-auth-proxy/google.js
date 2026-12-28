const productionApp = "https://web.pixelabs.in";
const productionCallback = "https://auth.pixelabs.in/oauth/google/callback";
const prefix = "__Host-pixelabs-google-";
const ttl = 600;
const encoder = new TextEncoder();

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function decode(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
}

function random() {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function cookieKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function flowCookie(flow, key) {
  const payload = base64url(encoder.encode(JSON.stringify(flow)));
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return cookie(
    flow.state,
    payload + "." + base64url(new Uint8Array(mac)),
    Math.max(0, Math.ceil((flow.exp - Date.now()) / 1000)),
  );
}

function cookie(state, value, age) {
  return prefix + state + "=" + value + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + age;
}

async function readFlow(request, state, key) {
  if (!/^[\w-]{43}$/.test(state ?? "")) return null;
  const name = prefix + state + "=";
  const entry = (request.headers.get("Cookie") || "")
    .split(";")
    .map((x) => x.trim())
    .find((x) => x.startsWith(name));
  if (!entry) return null;
  try {
    const [payload, mac] = entry.slice(name.length).split(".");
    if (!(await crypto.subtle.verify("HMAC", key, decode(mac), encoder.encode(payload))))
      return null;
    const flow = JSON.parse(new TextDecoder().decode(decode(payload)));
    return flow.state === state && flow.exp > Date.now() ? flow : null;
  } catch {
    return null;
  }
}

// The proxy shares this hostname. Keep Worker-owned cookies out of upstream requests.
export function stripGoogleCookies(headers) {
  const incoming = headers.get("Cookie");
  if (!incoming?.includes(prefix)) return;
  const remaining = incoming
    .split(";")
    .filter((c) => !c.trimStart().startsWith(prefix))
    .join(";")
    .trim();
  if (remaining) headers.set("Cookie", remaining);
  else headers.delete("Cookie");
}

export async function googleOAuth(
  request,
  env,
  app = productionApp,
  callback = productionCallback,
) {
  const url = new URL(request.url);
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    Vary: "Origin",
  });
  const json = (data, status = 200) => Response.json(data, { status, headers });
  const redirect = (to) => {
    headers.set("Location", to);
    return new Response(null, { status: 303, headers });
  };
  const path = url.pathname;
  const isCallback = path === "/oauth/google/callback";
  if (!isCallback) {
    if (request.headers.get("Origin") !== app) return json({ error: "origin" }, 403);
    headers.set("Access-Control-Allow-Origin", app);
    headers.set("Access-Control-Allow-Credentials", "true");
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "POST");
      headers.set("Access-Control-Allow-Headers", "Content-Type");
      return new Response(null, { status: 204, headers });
    }
  }
  if (request.method !== (isCallback ? "GET" : "POST")) return json({ error: "method" }, 405);
  const enabled =
    ["preview", "on"].includes(env.GOOGLE_OAUTH_MODE) &&
    env.GOOGLE_CLIENT_ID &&
    env.GOOGLE_CLIENT_SECRET &&
    env.GOOGLE_STATE_SECRET?.length >= 32;
  const retry = app + "/auth?google=legacy";
  if (!enabled) return isCallback ? redirect(retry) : json({ error: "unavailable" }, 409);
  const key = await cookieKey(env.GOOGLE_STATE_SECRET);

  if (isCallback) {
    const state = url.searchParams.get("state");
    const flow = await readFlow(request, state, key);
    if (!flow || flow.code) return redirect(retry);
    const finish = new URL("/google-sign-in", app);
    finish.searchParams.set("google_state", state);
    const code = url.searchParams.get("code");
    if (url.searchParams.has("error") || !code || code.length > 1024) {
      headers.set("Set-Cookie", cookie(state, "", 0));
      finish.searchParams.set("google_error", "1");
    } else {
      // Google codes are single-use. Only an origin-checked POST can redeem this cookie.
      headers.set("Set-Cookie", await flowCookie({ ...flow, code }, key));
    }
    return redirect(finish.href);
  }

  if (!request.headers.get("Content-Type")?.startsWith("application/json"))
    return json({ error: "json" }, 415);
  const input = await request.json().catch(() => null);
  if (path === "/oauth/google") {
    if (env.GOOGLE_OAUTH_MODE === "preview" && input?.preview !== true)
      return json({ error: "unavailable" }, 409);
    if (typeof input?.nonce !== "string" || !/^[a-f0-9]{64}$/.test(input.nonce))
      return json({ error: "nonce" }, 400);
    const state = random();
    const verifier = random();
    const challenge = base64url(
      new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier))),
    );
    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: callback,
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce: input.nonce,
      code_challenge: challenge,
      code_challenge_method: "S256",
    }).toString();
    headers.set(
      "Set-Cookie",
      await flowCookie({ state, verifier, exp: Date.now() + ttl * 1000 }, key),
    );
    return json({ url: auth.href, state });
  }
  if (path !== "/oauth/google/complete") return json({ error: "route" }, 404);
  const flow = await readFlow(request, input?.state, key);
  if (!flow?.code) return json({ error: "expired" }, 400);
  headers.set("Set-Cookie", cookie(flow.state, "", 0));
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: flow.code,
        code_verifier: flow.verifier,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: callback,
      }).toString(),
    });
    const result = await response.json().catch(() => null);
    if (response.ok && typeof result?.id_token === "string" && result.id_token)
      return json({ id_token: result.id_token });
    // Only log known OAuth error codes. Provider descriptions can contain request data.
    const knownErrors = [
      "invalid_client",
      "invalid_grant",
      "redirect_uri_mismatch",
      "unauthorized_client",
      "invalid_request",
    ];
    const reason = knownErrors.includes(result?.error) ? result.error : "unexpected_response";
    console.error("Google OAuth token exchange failed", { status: response.status, reason });
  } catch {
    console.error("Google OAuth token exchange failed", { reason: "network_error" });
  }
  return json({ error: "exchange_failed" }, 502);
}
