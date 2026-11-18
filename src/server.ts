import "./lib/error-capture";
import { toMarkdownResponse, wantsMarkdown } from "./lib/html-to-markdown";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

// Azure Static Web Apps' managed functions expose no global WebSocket. supabase-js
// (>= 2.108) refuses to construct a client without one — "Node.js 20 detected
// without native WebSocket support" — and that throw took the whole site down:
// every SSR route that touches Supabase returned 500.
//
// The server never opens a realtime channel; all SSR traffic goes over PostgREST.
// This satisfies the library's feature check and fails loudly if anything ever
// tries to open a socket from the server.
if (typeof (globalThis as { WebSocket?: unknown }).WebSocket === "undefined") {
  (globalThis as { WebSocket?: unknown }).WebSocket = class UnavailableWebSocket {
    constructor() {
      throw new Error("Realtime is not available in the server runtime");
    }
  };
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!body.includes('"unhandled":true') || !body.includes('"message":"HTTPError"')) {
    return response;
  }

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

// Browsers must never serve a stale HTML shell on regular visits: an old shell
// loads old JS chunks and resurrects already-fixed bugs (session/auth regressions).
// Using "private, no-cache, must-revalidate" forces browsers to revalidate on every
// navigation while still allowing instant back/forward cache (bfcache) restoration
// (unlike "no-store", which unconditionally disables bfcache).
function forceHtmlNoStore(request: Request, response: Response): Response {
  if (request.method !== "GET" && request.method !== "HEAD") return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) return response;
  response.headers.set("Cache-Control", "private, no-cache, must-revalidate");
  response.headers.delete("etag");
  response.headers.delete("last-modified");
  return response;
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      // Agent content negotiation (Accept: text/markdown): TanStack Start's
      // handler 406s non-HTML Accept headers, so render as HTML first, then
      // convert the response to markdown.
      // NOTE: for the agent API the Accept header is normalised below (the
      // router 406s non-HTML Accept), which used to make the API's own
      // `Accept: text/markdown` check unreachable — it always saw text/html.
      // So the API gets the equivalent query parameter instead, and the
      // markdown conversion step is skipped for it.
      const url = new URL(request.url);
      const isAgentApi = url.pathname.startsWith("/api/v1/");
      const wantsMd = wantsMarkdown(request);
      const markdown = wantsMd && !isAgentApi;

      let appRequest = request;
      if (wantsMd) {
        if (isAgentApi && !url.searchParams.has("format")) {
          url.searchParams.set("format", "markdown");
        }
        appRequest = new Request(isAgentApi ? url : request, {
          headers: new Headers(request.headers),
        });
        appRequest.headers.set("accept", "text/html");
      }
      const response = await handler.fetch(appRequest, env, ctx);
      const fixed = forceHtmlNoStore(request, await normalizeCatastrophicSsrResponse(response));
      if (markdown) {
        const mdResponse = await toMarkdownResponse(fixed);
        if (mdResponse) return mdResponse;
      }
      return fixed;
    } catch (error) {
      console.error(error);
      return forceHtmlNoStore(
        request,
        new Response(renderErrorPage(), {
          status: 500,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      );
    }
  },
};
