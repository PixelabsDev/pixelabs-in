import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/**
 * Same-origin relay for the Cloudflare content worker (D1 edge cache).
 *
 * Direct browser fetches from web.pixelabs.in to content.pixelabs.in are
 * blocked at the browser/edge layer ("Failed to fetch"), while
 * server-to-server calls to the worker pass fine. All edge reads therefore
 * go through these server functions: the browser only ever talks to its
 * own origin, and the server fetches the worker.
 *
 * The relay returns { ok, status, row/rows } so the client can show the
 * exact edge status in the author-only source badge. status < 0 marks a
 * transport/body problem (-1 unexpected body, -2 network error, -3 missing
 * VITE_CONTENT_URL); 0+ is the real HTTP status from the worker.
 */

// import.meta.env is statically inlined into the server bundle at build
// time (the .env written by CI only exists during the build); the
// process.env fallback covers any runtime-provided value.
const CONTENT_URL = (
  (import.meta.env.VITE_CONTENT_URL as string | undefined) ||
  process.env.VITE_CONTENT_URL ||
  ""
).replace(/\/$/, "");

// Cloudflare's bot filter in front of the worker 403s server-side calls
// that carry a generic/no User-Agent, while the same call with a regular
// browser UA passes (verified from Colab). This is our own server fetching
// our own public API, so present as a normal browser.
const WORKER_HEADERS: Record<string, string> = {
  Accept: "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36",
};

export const getEdgePostText = createServerFn({ method: "GET" })
  .inputValidator((d) => z.object({ slug: z.string().min(1).max(200) }).parse(d))
  .handler(async ({ data }) => {
    if (!CONTENT_URL) return { ok: false as const, status: -3 };
    try {
      // no-store: a cached 404 from the post's private era could otherwise
      // mask the D1 row restored after re-publishing.
      const res = await fetch(`${CONTENT_URL}/posts/${encodeURIComponent(data.slug)}`, {
        headers: WORKER_HEADERS,
        cache: "no-store",
      });
      if (!res.ok) return { ok: false as const, status: res.status };
      const row = await res.json();
      if (!row || typeof row.slug !== "string") return { ok: false as const, status: -1 };
      return { ok: true as const, row };
    } catch {
      return { ok: false as const, status: -2 };
    }
  });

export const getEdgePostList = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        category: z.string().min(1).max(100).nullish(),
        authors: z.array(z.string().min(1).max(100)).max(50).nullish(),
        limit: z.number().int().min(1).max(100).nullish(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!CONTENT_URL) return { ok: false as const, status: -3 };
    try {
      const params = new URLSearchParams();
      if (data.limit) params.set("limit", String(data.limit));
      if (data.category) params.set("category", data.category);
      if (data.authors?.length) params.set("authors", data.authors.join(","));
      const res = await fetch(`${CONTENT_URL}/posts?${params.toString()}`, {
        headers: WORKER_HEADERS,
        cache: "no-store",
      });
      if (!res.ok) return { ok: false as const, status: res.status };
      const rows = await res.json();
      if (!Array.isArray(rows)) return { ok: false as const, status: -1 };
      return { ok: true as const, rows };
    } catch {
      return { ok: false as const, status: -2 };
    }
  });
