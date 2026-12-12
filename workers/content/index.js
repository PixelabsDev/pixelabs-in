/**
 * pixelabs-content — worker entry point
 *
 * Adds a public status page on top of the existing content API worker:
 *
 *   GET /health   (also /status)   → status page for the content API
 *   GET /health?format=json        → machine-readable JSON
 *
 * Every other route (and every non-GET method) is delegated unchanged
 * to ./worker.js, so the existing /posts, /sync, /delete, /sync-slug
 * and /__backfill behaviour is untouched.
 */
import base from "./worker.js";
import { healthResponse } from "./health.js";
import { handleAiAnalyze, handleAiBackfill } from "./ai-analyze.js";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (path === "/ai/analyze") {
      return handleAiAnalyze(request, env);
    }

    if (path === "/ai/backfill") {
      return handleAiBackfill(request, env);
    }

    if ((path === "/health" || path === "/status") && request.method === "GET") {
      return healthResponse(request, env, url);
    }

    return base.fetch(request, env, ctx);
  },
};
