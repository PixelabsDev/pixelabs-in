// Same-site front door for the Azure PR build and its isolated OAuth cookies.
import { googleOAuth, stripGoogleCookies } from "./google.js";

const origin = "https://auth-test.pixelabs.in";
const callback = origin + "/oauth/google/callback";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.origin !== origin) return new Response(null, { status: 404 });
    if (url.pathname === "/oauth/google" || url.pathname.startsWith("/oauth/google/")) {
      return googleOAuth(request, env, origin, callback);
    }
    const branchApi = /^\/(auth|rest|functions|storage|realtime|graphql)\/v1(?:\/|$)/.test(
      url.pathname,
    );
    if (branchApi) {
      const ref = env.PREVIEW_SUPABASE_REF;
      if (!/^[a-z]{20}$/.test(ref ?? "") || ref === "jydvotfwvhealwwceiel") {
        return Response.json(
          { message: "Supabase test branch is not configured." },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      url.hostname = ref + ".supabase.co";
    } else {
      if (
        !/^gentle-sky-0fca2ea10-\d+\.centralus\.4\.azurestaticapps\.net$/.test(
          env.AZURE_PR_HOST ?? "",
        )
      )
        return new Response("Azure preview is not configured.", { status: 503 });
      url.hostname = env.AZURE_PR_HOST;
    }
    const upstream = new Request(url, request);
    stripGoogleCookies(upstream.headers);
    upstream.headers.set("Host", url.hostname);
    return fetch(upstream, { redirect: "manual", cache: "no-store" });
  },
};
