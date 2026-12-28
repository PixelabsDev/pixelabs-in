import { describe, expect, test, spyOn } from "bun:test";
import worker from "./index.js";

const origin = "https://web.pixelabs.in";
const root = "https://auth.pixelabs.in/oauth/google";
const config = {
  GOOGLE_OAUTH_MODE: "preview",
  GOOGLE_CLIENT_ID: "test-client",
  GOOGLE_CLIENT_SECRET: "fixture",
  GOOGLE_STATE_SECRET: "test-key-only-for-the-local-unit-suite",
};
const digest = async (s) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
const post = (url, body, cookie = "", source = origin) =>
  new Request(url, {
    method: "POST",
    headers: { Origin: source, Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
const getCookie = (r) => r.headers.get("Set-Cookie").split(";")[0];
const start = (preview = true) => post(root, { nonce: "a".repeat(64), preview });

describe("branded Google OAuth", () => {
  test("requires configured preview or rollout and the web origin", async () => {
    expect((await worker.fetch(start(), {})).status).toBe(409);
    expect((await worker.fetch(start(false), config)).status).toBe(409);
    expect((await worker.fetch(start(), { ...config, GOOGLE_CLIENT_SECRET: "" })).status).toBe(409);
    expect((await worker.fetch(post(root, {}, "", "https://example.com"), config)).status).toBe(
      403,
    );
    expect((await worker.fetch(start(false), { ...config, GOOGLE_OAUTH_MODE: "on" })).status).toBe(
      200,
    );
  });

  test("exchanges a browser-bound code with the same callback and PKCE verifier", async () => {
    const initial = await worker.fetch(start(), config);
    expect(initial.headers.get("Set-Cookie")).toContain("HttpOnly; Secure; SameSite=Lax");
    const { url, state } = await initial.json();
    const google = new URL(url);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("nonce")).toBe("a".repeat(64));
    expect(google.searchParams.get("redirect_uri")).toBe(root + "/callback");
    const cb = (cookie) =>
      new Request(root + "/callback?code=fixture-code&state=" + state, {
        headers: { Cookie: cookie },
      });
    expect((await worker.fetch(cb(""), config)).headers.get("Location")).toContain("google=legacy");
    const accepted = await worker.fetch(cb(getCookie(initial)), config);
    expect(accepted.headers.get("Location")).toBe(origin + "/google-sign-in?google_state=" + state);
    const fetchMock = spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      expect(url).toBe("https://oauth2.googleapis.com/token");
      const body = new URLSearchParams(init.body);
      expect(body.get("redirect_uri")).toBe(root + "/callback");
      expect(body.get("code")).toBe("fixture-code");
      const challenge = Buffer.from(await digest(body.get("code_verifier"))).toString("base64url");
      expect(challenge).toBe(google.searchParams.get("code_challenge"));
      return Response.json({ id_token: "fixture-id-token", access_token: "not-returned" });
    });
    try {
      expect(
        (await worker.fetch(post(root + "/complete", { state }, getCookie(initial)), config))
          .status,
      ).toBe(400);
      const complete = await worker.fetch(
        post(root + "/complete", { state }, getCookie(accepted)),
        config,
      );
      expect(await complete.json()).toEqual({ id_token: "fixture-id-token" });
      expect(complete.headers.get("Set-Cookie")).toContain("Max-Age=0");
      expect(complete.headers.get("Cache-Control")).toBe("no-store");
      expect(complete.headers.get("Access-Control-Allow-Origin")).toBe(origin);
    } finally {
      fetchMock.mockRestore();
    }
  });

  test("retains upstream responses and excludes handshake cookies from proxied requests", async () => {
    const result = new Response("ok", { status: 200 });
    const f = spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      expect(url.hostname).toBe("jydvotfwvhealwwceiel.supabase.co");
      expect(init.headers.get("Cookie")).toBe("other=ok");
      expect(init.redirect).toBe("manual");
      return result;
    });
    try {
      for (const path of ["/auth/v1/health", "/rest/v1/"]) {
        expect(
          await worker.fetch(
            new Request("https://auth.pixelabs.in" + path, {
              headers: { Cookie: "__Host-pixelabs-google-test=temp; other=ok" },
            }),
            config,
          ),
        ).toBe(result);
      }
    } finally {
      f.mockRestore();
    }
  });
});
