const upstreamHost = "jydvotfwvhealwwceiel.supabase.co";

export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = "https:";
    url.host = upstreamHost;
    url.port = "";

    const headers = new Headers(request.headers);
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
