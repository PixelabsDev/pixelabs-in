# pixelabs-content (Cloudflare Worker + D1)

Serves the text of published public articles from Cloudflare's edge.

## Setup (one-time, via the Cloudflare dashboard)

1. Storage & Databases → D1 → Create database: `pixelabs_content`.
2. Compute (Workers) → Create Worker: `pixelabs-content` → paste `worker.js` → Deploy.
3. Worker → Settings → Bindings → Add → D1: variable name `DB`, select the database.
4. Worker → Settings → Variables and Secrets:
   - `SYNC_TOKEN` — any long random string (same value as the Supabase secret CONTENT_SYNC_TOKEN)
   - `SUPABASE_URL` — the project URL
   - `SUPABASE_SERVICE_KEY` — service role key (only used by /__backfill)
5. Visit `https://<worker>.workers.dev/__backfill?token=<SYNC_TOKEN>` once to load existing posts.
6. Supabase → Edge Functions → sync-post → Secrets:
   - `CONTENT_API_URL` = https://<worker>.workers.dev
   - `CONTENT_SYNC_TOKEN` = same SYNC_TOKEN
7. In the site repo, set `VITE_CONTENT_URL` in `.env` to the worker URL and deploy.

## Workers AI Binding (`POST /ai/analyze`)

`wrangler.jsonc` configures the Cloudflare Workers AI binding (`"ai": { "binding": "AI" }`) for publish-time article moderation and metadata extraction using `@cf/cloudflare/clairic-flash` (`ai-analyze.js`). Callers authenticate via a Supabase user JWT or `Bearer SYNC_TOKEN`.

To validate or deploy manually from `workers/content/`:

```bash
wrangler deploy --config wrangler.jsonc --dry-run
```

The D1 schema is created automatically — no SQL console needed.
Private/unpublished posts never enter D1; the app reads them from Supabase (RLS).
