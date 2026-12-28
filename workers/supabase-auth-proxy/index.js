import { googleOAuth, stripGoogleCookies } from "./google.js";

const upstreamHost = "jydvotfwvhealwwceiel.supabase.co";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/oauth/google" || url.pathname.startsWith("/oauth/google/")) {
      return googleOAuth(request, env);
    }
    url.protocol = "https:";
    url.host = upstreamHost;
    url.port = "";

    const headers = new Headers(request.headers);
    stripGoogleCookies(headers);
    headers.set("Host", upstreamHost);
    return fetch(url, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? null : request.body,
      redirect: "manual",
      cache: "no-store",
    });
  },
};
