# pixelabs-content (Cloudflare Worker + D1)

Serves the text of published public articles from Cloudflare's edge.

## Setup (one-time, via the Cloudflare dashboard)

1. Storage & Databases → D1 → Create database: `pixelabs_content`.
2. Compute (Workers) → Create Worker: `pixelabs-content` → paste `worker.js` → Deploy.
3. Worker → Settings → Bindings → Add → D1: variable name `DB`, select the database.
4. Worker → Settings → Variables and Secrets:
   - `SYNC_TOKEN` — any long random string (same value as the Supabase secret CONTENT_SYNC_TOKEN)
   - `SUPABASE_URL` — the project URL
   - `SUPABASE_ANON_KEY` — anon key used to enforce RLS for public queries
   - `SUPABASE_SERVICE_KEY` — service role key (only used by /__backfill and admin paths)
5. Visit `https://<worker>.workers.dev/__backfill?token=<SYNC_TOKEN>` once to load existing posts.
6. Supabase → Edge Functions → sync-post → Secrets:
   - `CONTENT_API_URL` = https://<worker>.workers.dev
   - `CONTENT_SYNC_TOKEN` = same SYNC_TOKEN
7. In the site repo, set `VITE_CONTENT_URL` in `.env` to the worker URL and deploy.

The D1 schema is created automatically — no SQL console needed.
Private/unpublished posts never enter D1; the app reads them from Supabase (RLS).
