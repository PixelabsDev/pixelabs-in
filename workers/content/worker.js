/**
 * pixelabs-content — Cloudflare Worker + D1 (v3)
 *
 * GET  /posts/:slug   full article text (live privacy-verified, cached 60s)
 * GET  /posts         light list for feeds (live privacy-verified, 60s)
 * POST /sync          upsert articles (Bearer SYNC_TOKEN)
 * POST /delete        remove an article (Bearer SYNC_TOKEN)
 * POST /sync-slug     on-demand refresh/purge by the app (Supabase user JWT)
 * GET  /__backfill    pull every public article from Supabase + purge stale
 *
 * v2: schema via prepare().run() (no exec()), ensureSchema() on every
 * write path, and every handler returns errors as readable JSON so
 * failures can be diagnosed in-browser.
 *
 * v3 — private-post leak fix: the D1 rows are a CACHE, not a source of
 * truth. A post made private (or unpublished/deleted) used to keep being
 * served from its stale cached copy forever. Every read path now verifies
 * the live state in Supabase and purges stale rows, and the app calls
 * /sync-slug right after a privacy toggle so the cache updates instantly.
 * Reads fail CLOSED when live state can't be verified.
 *
 * v4 — self-healing in both directions: a cache MISS now also checks the
 * live source, so a post that was private (purged from D1) and is made
 * public again is restored to the cache and served in the same request
 * (no dependence on the app's sync call). cover_image_ai column support
 * restored in all write paths.
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

function json(data, init = {}) {
  return new Response(JSON.stringify(data), {
    ...init,
    // v4.3: default to no-store — a cached 404 could mask a post that was
    // made public again moments later. Success paths override this with
    // "public, max-age=60" via init.headers.
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS,
      ...(init.headers ?? {}),
    },
  });
}

const COLS =
  "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at";

// v3: query Supabase REST with the service key (server-side only).
async function supabaseGet(env, restPath) {
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${restPath}`, {
    headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` },
  });
  return res.json();
}

// v4: read the CURRENT state of one post from Supabase and make D1 match.
// public+published → upsert and return the flat row; anything else → purge
// and return null. Used by /sync-slug AND the cache-miss read path, so the
// cache heals in BOTH directions (private → removed, public → restored).
async function syncOne(env, slug) {
  const rows = await supabaseGet(
    env,
    `posts?select=id,slug,title,excerpt,content,cover_image_url,cover_image_ai,author_id,published,is_private,published_at,created_at,updated_at,category:categories(id,name,slug)&slug=eq.${encodeURIComponent(slug)}&limit=1`,
  );
  const p = Array.isArray(rows) && rows[0];
  if (!p || p.published === false || p.is_private === true) {
    const stmts = [env.DB.prepare(`delete from posts where slug = ?`).bind(slug)];
    if (p && p.id) stmts.push(env.DB.prepare(`delete from posts where id = ?`).bind(String(p.id)));
    await env.DB.batch(stmts);
    return null;
  }
  const cat = p.category ?? null;
  const words = (p.content ?? "").trim().split(/\s+/).filter(Boolean).length;
  await env.DB.prepare(
    `insert into posts (id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at)
     values (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,1,0,?12,?13,?14,?15)
     on conflict (id) do update set
       slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, content=excluded.content,
       cover_image_url=excluded.cover_image_url, cover_image_ai=excluded.cover_image_ai, author_id=excluded.author_id,
       category_id=excluded.category_id, category_name=excluded.category_name, category_slug=excluded.category_slug,
       reading_minutes=excluded.reading_minutes, published_at=excluded.published_at,
       created_at=excluded.created_at, updated_at=excluded.updated_at`,
  )
    .bind(
      String(p.id),
      String(p.slug),
      p.title ?? "",
      p.excerpt ?? null,
      p.content ?? "",
      p.cover_image_url ?? null,
      p.cover_image_ai === true ? 1 : 0,
      p.author_id ?? null,
      cat?.id ?? null,
      cat?.name ?? null,
      cat?.slug ?? null,
      Math.max(1, Math.round(words / 220)),
      p.published_at ?? null,
      p.created_at ?? null,
      p.updated_at ?? null,
    )
    .run();
  return {
    id: String(p.id),
    slug: p.slug,
    title: p.title ?? "",
    excerpt: p.excerpt ?? null,
    content: p.content ?? "",
    cover_image_url: p.cover_image_url ?? null,
    cover_image_ai: p.cover_image_ai === true ? 1 : 0,
    author_id: p.author_id ?? null,
    category_id: cat?.id ?? null,
    category_name: cat?.name ?? null,
    category_slug: cat?.slug ?? null,
    published: 1,
    is_private: 0,
    reading_minutes: Math.max(1, Math.round(words / 220)),
    published_at: p.published_at ?? null,
    created_at: p.created_at ?? null,
    updated_at: p.updated_at ?? null,
  };
}

// v4.4: run once per isolate and check the column list first — the old
// always-attempt ALTER (with a catch) kept succeeding at the JS level but
// D1 telemetry logged "duplicate column name" errors on every sync, and
// the DDL round-trips added latency to every request.
let schemaPromise = null;
function ensureSchema(env) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await env.DB.prepare(
        `create table if not exists posts (id text primary key, slug text not null unique, title text not null, excerpt text, content text not null default '', cover_image_url text, cover_image_ai integer not null default 0, author_id text, category_id text, category_name text, category_slug text, published integer not null default 1, is_private integer not null default 0, reading_minutes integer not null default 1, published_at text, created_at text, updated_at text)`,
      ).run();
      await env.DB.prepare(
        `create index if not exists posts_public_idx on posts (published, is_private, published_at)`,
      ).run();
      // Disclosure column for AI-generated cover images: only add when the
      // table actually lacks it, so no error span is ever emitted.
      try {
        const cols = await env.DB.prepare(`pragma table_info(posts)`).all();
        const has = (cols.results || []).some((c) => c.name === "cover_image_ai");
        if (has) return;
      } catch {
        /* pragma unavailable — fall through and try the ALTER */
      }
      try {
        await env.DB.prepare(
          `alter table posts add column cover_image_ai integer not null default 0`,
        ).run();
      } catch {
        /* column already exists */
      }
    })().catch((err) => {
      schemaPromise = null; // transient failure — retry on the next request
      throw err;
    });
  }
  return schemaPromise;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // v4.2: tolerate trailing slashes so /posts/ and /posts/<slug>/ hit the
    // same handlers as /posts and /posts/<slug> (browsers and typed URLs
    // often append one).
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });

    const token = env.SYNC_TOKEN;
    const authorized =
      (!!token && request.headers.get("Authorization") === `Bearer ${token}`) ||
      (!!token && url.searchParams.get("token") === token);

    try {
      // GET /posts/:slug — one full public article
      const one = path.match(/^\/posts\/([^/]+)$/);
      if (one && request.method === "GET") {
        await ensureSchema(env);
        const row = await env.DB.prepare(
          `select ${COLS} from posts where slug = ? and published = 1 and is_private = 0`,
        )
          .bind(decodeURIComponent(one[1]))
          .first();
        if (!row) {
          // v4: cache miss — heal from the live source. A post that was
          // private (purged) and is now public again is restored to the
          // cache and served in the same request.
          const fresh = await syncOne(env, decodeURIComponent(one[1]));
          if (!fresh) return json({ error: "not_found" }, { status: 404 });
          return json(fresh, { headers: { "Cache-Control": "public, max-age=60" } });
        }
        // v3: verify live privacy state; purge the stale row if it changed.
        // Fails CLOSED (404) when the live state can't be verified.
        const slug = decodeURIComponent(one[1]);
        const live = await supabaseGet(
          env,
          `posts?select=id,published,is_private&slug=eq.${encodeURIComponent(slug)}`,
        );
        const liveRow = Array.isArray(live) && live[0];
        if (!liveRow) return json({ error: "not_found" }, { status: 404 });
        if (liveRow.published !== true || liveRow.is_private === true) {
          await env.DB.prepare(`delete from posts where slug = ?`).bind(slug).run();
          return json({ error: "not_found" }, { status: 404 });
        }
        return json(row, { headers: { "Cache-Control": "public, max-age=60" } });
      }

      // GET /posts — light list for feeds (cached 1h)
      if (path === "/posts" && request.method === "GET") {
        await ensureSchema(env);
        // v3: only ids that are public RIGHT NOW (fail closed on error).
        // NOTE: up to 1000 public posts; paginate here if the site grows.
        const live = await supabaseGet(
          env,
          "posts?select=id,slug&published=eq.true&is_private=eq.false&limit=1000",
        );
        if (!Array.isArray(live)) return json({ error: "upstream_unavailable" }, { status: 503 });
        const liveIds = new Set(live.map((r) => String(r.id)));
        const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "30", 10) || 30, 100);
        const category = url.searchParams.get("category");
        const authors = (url.searchParams.get("authors") ?? "").split(",").filter(Boolean);
        let sql = `select id, slug, title, excerpt, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, is_private, reading_minutes, published_at, created_at from posts where published = 1 and is_private = 0`;
        const binds = [];
        if (category) {
          sql += ` and category_id = ?`;
          binds.push(category);
        }
        if (authors.length) {
          sql += ` and author_id in (${authors.map(() => "?").join(",")})`;
          binds.push(...authors);
        }
        sql += ` order by coalesce(published_at, created_at) desc limit ?`;
        binds.push(limit);
        const { results } = await env.DB.prepare(sql)
          .bind(...binds)
          .all();
        let visible = (results ?? []).filter((r) => liveIds.has(String(r.id)));
        // v4.1: heal public posts missing from the cache (e.g. made public
        // again after a purge) so the feed list is complete without anyone
        // having to open the post URL first.
        const haveIds = new Set((results ?? []).map((r) => String(r.id)));
        const missing = live.filter((r) => r && r.slug && !haveIds.has(String(r.id))).slice(0, 10);
        if (missing.length) {
          for (const m of missing) {
            try {
              await syncOne(env, String(m.slug));
            } catch {
              /* retry on next call */
            }
          }
          const rerun = await env.DB.prepare(sql)
            .bind(...binds)
            .all();
          visible = (rerun.results ?? []).filter((r) => liveIds.has(String(r.id)));
        }
        return json(visible, { headers: { "Cache-Control": "public, max-age=60" } });
      }

      // POST /sync — upsert (private/unpublished payloads are removed instead)
      if (path === "/sync" && request.method === "POST") {
        if (!authorized) return json({ error: "unauthorized" }, { status: 401 });
        await ensureSchema(env);
        const body = await request.json();
        const posts = Array.isArray(body) ? body : [body];
        let upserts = 0;
        let deletes = 0;
        const stmts = [];
        for (const p of posts) {
          if (!p || !p.id || !p.slug) continue;
          if (p.published === false || p.is_private === true) {
            stmts.push(
              env.DB.prepare(`delete from posts where id = ? or slug = ?`).bind(
                String(p.id),
                String(p.slug),
              ),
            );
            deletes += 1;
            continue;
          }
          stmts.push(
            env.DB.prepare(
              `insert into posts (id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at)
             values (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,1,0,?12,?13,?14,?15)
             on conflict (id) do update set
               slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, content=excluded.content,
               cover_image_url=excluded.cover_image_url, cover_image_ai=excluded.cover_image_ai, author_id=excluded.author_id, category_id=excluded.category_id,
               category_name=excluded.category_name, category_slug=excluded.category_slug,
               reading_minutes=excluded.reading_minutes, published_at=excluded.published_at,
               created_at=excluded.created_at, updated_at=excluded.updated_at`,
            ).bind(
              String(p.id),
              String(p.slug),
              p.title ?? "",
              p.excerpt ?? null,
              p.content ?? "",
              p.cover_image_url ?? null,
              p.cover_image_ai === true ? 1 : 0,
              p.author_id ?? null,
              p.category_id ?? null,
              p.category_name ?? null,
              p.category_slug ?? null,
              Math.max(1, Number(p.reading_minutes ?? 1) || 1),
              p.published_at ?? null,
              p.created_at ?? null,
              p.updated_at ?? null,
            ),
          );
          upserts += 1;
        }
        if (stmts.length) await env.DB.batch(stmts);
        return json({ upserted: upserts, removed: deletes });
      }

      // POST /delete
      if (path === "/delete" && request.method === "POST") {
        if (!authorized) return json({ error: "unauthorized" }, { status: 401 });
        await ensureSchema(env);
        const { slug, id } = await request.json();
        if (slug) await env.DB.prepare(`delete from posts where slug = ?`).bind(String(slug)).run();
        else if (id) await env.DB.prepare(`delete from posts where id = ?`).bind(String(id)).run();
        return json({ deleted: true });
      }

      // POST /sync-slug — v3: on-demand refresh/purge for one post. Called by
      // the app right after an edit or privacy toggle; authorized with a valid
      // Supabase user JWT (verified server-side), and the worker reads the
      // current row itself with the service key — the client never sends
      // cache content, only the slug.
      if (path === "/sync-slug" && request.method === "POST") {
        const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
          return json(
            { error: "missing SUPABASE_URL / SUPABASE_SERVICE_KEY variables" },
            { status: 500 },
          );
        }
        const jwt = request.headers.get("Authorization") ?? "";
        if (!jwt.startsWith("Bearer ")) return json({ error: "unauthorized" }, { status: 401 });
        const who = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
          headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: jwt },
        });
        if (!who.ok) return json({ error: "unauthorized" }, { status: 401 });
        const body = await request.json().catch(() => ({}));
        const slug = body && typeof body.slug === "string" ? body.slug : "";
        if (!slug || slug.length > 200) return json({ error: "bad_request" }, { status: 400 });
        await ensureSchema(env);
        const row = await syncOne(env, slug);
        return json(row ? { upserted: true } : { removed: true });
      }

      // GET /__backfill?token=... — one-time (or repair) pull from Supabase
      if (path === "/__backfill" && request.method === "GET") {
        if (!authorized) return json({ error: "unauthorized" }, { status: 401 });
        const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
          return json(
            { error: "missing SUPABASE_URL / SUPABASE_SERVICE_KEY variables" },
            { status: 500 },
          );
        }
        await ensureSchema(env);
        const all = [];
        // Fetch first page and get total exact count
        const firstRes = await fetch(
          `${SUPABASE_URL}/rest/v1/posts?select=id,slug,title,excerpt,content,cover_image_url,cover_image_ai,author_id,published,is_private,published_at,created_at,updated_at,category:categories(id,name,slug)&published=eq.true&is_private=eq.false&order=created_at.asc&limit=500&offset=0`,
          {
            headers: {
              apikey: SUPABASE_SERVICE_KEY,
              Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
              Prefer: "count=exact",
            },
          },
        );
        const firstRows = await firstRes.json();
        if (!Array.isArray(firstRows)) {
          if (firstRows && firstRows.message) {
            return json(
              {
                error: "supabase query failed",
                detail: firstRows.message,
                status: firstRes.status,
              },
              { status: 502 },
            );
          }
        } else {
          all.push(...firstRows);

          let totalCount = firstRows.length;
          const range = firstRes.headers.get("content-range");
          if (range) {
            const m = range.match(/\/(\d+)/);
            if (m) totalCount = parseInt(m[1], 10);
          }

          if (totalCount > 500) {
            const promises = [];
            for (let from = 500; from < totalCount; from += 500) {
              promises.push(
                fetch(
                  `${SUPABASE_URL}/rest/v1/posts?select=id,slug,title,excerpt,content,cover_image_url,cover_image_ai,author_id,published,is_private,published_at,created_at,updated_at,category:categories(id,name,slug)&published=eq.true&is_private=eq.false&order=created_at.asc&limit=500&offset=${from}`,
                  {
                    headers: {
                      apikey: SUPABASE_SERVICE_KEY,
                      Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
                    },
                  },
                ).then(async (res) => {
                  const data = await res.json();
                  return { status: res.status, data };
                }),
              );
            }
            const results = await Promise.all(promises);
            for (const { status, data: rows } of results) {
              if (!Array.isArray(rows)) {
                if (rows && rows.message) {
                  return json(
                    {
                      error: "supabase query failed on parallel fetch",
                      detail: rows.message,
                      status,
                    },
                    { status: 502 },
                  );
                }
              } else {
                all.push(...rows);
              }
            }
          }
        }
        const mapped = all.map((p) => {
          const cat = p.category ?? null;
          const words = (p.content ?? "").trim().split(/\s+/).filter(Boolean).length;
          return {
            id: p.id,
            slug: p.slug,
            title: p.title ?? "",
            excerpt: p.excerpt ?? null,
            content: p.content ?? "",
            cover_image_url: p.cover_image_url ?? null,
            cover_image_ai: p.cover_image_ai === true,
            author_id: p.author_id ?? null,
            category_id: cat?.id ?? null,
            category_name: cat?.name ?? null,
            category_slug: cat?.slug ?? null,
            published: true,
            is_private: false,
            reading_minutes: Math.max(1, Math.round(words / 220)),
            published_at: p.published_at ?? null,
            created_at: p.created_at ?? null,
            updated_at: p.updated_at ?? null,
          };
        });
        // upsert directly (batches of 25 prepared statements)
        for (let i = 0; i < mapped.length; i += 25) {
          const batch = mapped.slice(i, i + 25).map((p) =>
            env.DB.prepare(
              `insert into posts (id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at)
             values (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,1,0,?12,?13,?14,?15)
             on conflict (id) do update set
               slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, content=excluded.content,
               cover_image_url=excluded.cover_image_url, cover_image_ai=excluded.cover_image_ai, author_id=excluded.author_id, category_id=excluded.category_id,
               category_name=excluded.category_name, category_slug=excluded.category_slug,
               reading_minutes=excluded.reading_minutes, published_at=excluded.published_at,
               created_at=excluded.created_at, updated_at=excluded.updated_at`,
            ).bind(
              String(p.id),
              String(p.slug),
              p.title ?? "",
              p.excerpt ?? null,
              p.content ?? "",
              p.cover_image_url ?? null,
              p.cover_image_ai === true ? 1 : 0,
              p.author_id ?? null,
              p.category_id ?? null,
              p.category_name ?? null,
              p.category_slug ?? null,
              Math.max(1, Number(p.reading_minutes ?? 1) || 1),
              p.published_at ?? null,
              p.created_at ?? null,
              p.updated_at ?? null,
            ),
          );
          if (batch.length) await env.DB.batch(batch);
        }
        // v3: purge cached rows that are no longer public.
        let purged = 0;
        if (mapped.length === 0) {
          const r = await env.DB.prepare(`delete from posts`).run();
          purged = r.meta?.changes ?? 0;
        } else {
          const ids = mapped.map((p) => String(p.id));
          const ph = ids.map(() => "?").join(",");
          const r = await env.DB.prepare(`delete from posts where id not in (${ph})`)
            .bind(...ids)
            .run();
          purged = r.meta?.changes ?? 0;
        }
        return json({ backfilled: mapped.length, purged_stale: purged });
      }

      return json({ error: "not_found" }, { status: 404 });
    } catch (err) {
      return json({ error: String(err && err.message ? err.message : err), path }, { status: 500 });
    }
  },
};
