/**
 * pixelabs-content — Cloudflare Worker + D1 (v2)
 *
 * GET  /posts/:slug   full article text (cached 1h)
 * GET  /posts         light list for feeds (cached 1h)
 * POST /sync          upsert articles (Bearer SYNC_TOKEN)
 * POST /delete        remove an article (Bearer SYNC_TOKEN)
 * GET  /__backfill    pull every public article from Supabase once
 *
 * v2: schema via prepare().run() (no exec()), ensureSchema() on every
 * write path, and every handler returns errors as readable JSON so
 * failures can be diagnosed in-browser.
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
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...(init.headers ?? {}) },
  });
}

const COLS = "id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at";

async function ensureSchema(env) {
  await env.DB.prepare(
    `create table if not exists posts (id text primary key, slug text not null unique, title text not null, excerpt text, content text not null default '', cover_image_url text, author_id text, category_id text, category_name text, category_slug text, published integer not null default 1, is_private integer not null default 0, reading_minutes integer not null default 1, published_at text, created_at text, updated_at text)`,
  ).run();
  await env.DB.prepare(
    `create index if not exists posts_public_idx on posts (published, is_private, published_at)`,
  ).run();
  try {
    // Disclosure column for AI-generated cover images (idempotent).
    await env.DB.prepare(`alter table posts add column cover_image_ai integer not null default 0`).run();
  } catch { /* column already exists */ }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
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
        if (!row) return json({ error: "not_found" }, { status: 404 });
        return json(row, { headers: { "Cache-Control": "public, max-age=3600" } });
      }

      // GET /posts — light list for feeds (cached 1h)
      if (path === "/posts" && request.method === "GET") {
        await ensureSchema(env);
        const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "30", 10) || 30, 100);
        const category = url.searchParams.get("category");
        const authors = (url.searchParams.get("authors") ?? "").split(",").filter(Boolean);
        let sql = `select id, slug, title, excerpt, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, is_private, reading_minutes, published_at, created_at from posts where published = 1 and is_private = 0`;
        const binds = [];
        if (category) { sql += ` and category_id = ?`; binds.push(category); }
        if (authors.length) { sql += ` and author_id in (${authors.map(() => "?").join(",")})`; binds.push(...authors); }
        sql += ` order by coalesce(published_at, created_at) desc limit ?`;
        binds.push(limit);
        const { results } = await env.DB.prepare(sql).bind(...binds).all();
        return json(results ?? [], { headers: { "Cache-Control": "public, max-age=3600" } });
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
            stmts.push(env.DB.prepare(`delete from posts where id = ? or slug = ?`).bind(String(p.id), String(p.slug)));
            deletes += 1;
            continue;
          }
          stmts.push(env.DB.prepare(
            `insert into posts (id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at)
             values (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,1,0,?11,?12,?13,?14,?15)
             on conflict (id) do update set
               slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, content=excluded.content,
               cover_image_url=excluded.cover_image_url, cover_image_ai=excluded.cover_image_ai, author_id=excluded.author_id, category_id=excluded.category_id,
               category_name=excluded.category_name, category_slug=excluded.category_slug,
               reading_minutes=excluded.reading_minutes, published_at=excluded.published_at, created_at=excluded.created_at, updated_at=excluded.updated_at`,
          ).bind(
            String(p.id), String(p.slug), p.title ?? "", p.excerpt ?? null, p.content ?? "",
            p.cover_image_url ?? null, p.cover_image_ai === true ? 1 : 0, p.author_id ?? null, p.category_id ?? null,
            p.category_name ?? null, p.category_slug ?? null,
            Math.max(1, Number(p.reading_minutes ?? 1) || 1),
            p.published_at ?? null, p.created_at ?? null, p.updated_at ?? null,
          ));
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

      // GET /__backfill?token=... — one-time (or repair) pull from Supabase
      if (path === "/__backfill" && request.method === "GET") {
        if (!authorized) return json({ error: "unauthorized" }, { status: 401 });
        const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
        if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
          return json({ error: "missing SUPABASE_URL / SUPABASE_SERVICE_KEY variables" }, { status: 500 });
        }
        await ensureSchema(env);
        const all = [];
        let from = 0;
        for (;;) {
          const res = await fetch(
            `${SUPABASE_URL}/rest/v1/posts?select=id,slug,title,excerpt,content,cover_image_url,cover_image_ai,author_id,published,is_private,published_at,created_at,updated_at,category:categories(id,name,slug)&published=eq.true&is_private=eq.false&order=created_at.asc&limit=500&offset=${from}`,
            { headers: { apikey: SUPABASE_SERVICE_KEY, Authorization: `Bearer ${SUPABASE_SERVICE_KEY}` } },
          );
          const rows = await res.json();
          if (!Array.isArray(rows) || rows.length === 0) {
            if (!Array.isArray(rows) && rows.message) {
              return json({ error: "supabase query failed", detail: rows.message, status: res.status }, { status: 502 });
            }
            break;
          }
          all.push(...rows);
          if (rows.length < 500) break;
          from += 500;
        }
        const mapped = all.map((p) => {
          const cat = p.category ?? null;
          const words = (p.content ?? "").trim().split(/\s+/).filter(Boolean).length;
          return {
            id: p.id, slug: p.slug, title: p.title ?? "", excerpt: p.excerpt ?? null, content: p.content ?? "",
            cover_image_url: p.cover_image_url ?? null, cover_image_ai: p.cover_image_ai === true, author_id: p.author_id ?? null,
            category_id: cat?.id ?? null, category_name: cat?.name ?? null, category_slug: cat?.slug ?? null,
            published: true, is_private: false,
            reading_minutes: Math.max(1, Math.round(words / 220)),
            published_at: p.published_at ?? null, created_at: p.created_at ?? null, updated_at: p.updated_at ?? null,
          };
        });
        // upsert directly (batches of 25 prepared statements)
        for (let i = 0; i < mapped.length; i += 25) {
          const batch = mapped.slice(i, i + 25).map((p) => env.DB.prepare(
            `insert into posts (id, slug, title, excerpt, content, cover_image_url, cover_image_ai, author_id, category_id, category_name, category_slug, published, is_private, reading_minutes, published_at, created_at, updated_at)
             values (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,1,0,?11,?12,?13,?14,?15)
             on conflict (id) do update set
               slug=excluded.slug, title=excluded.title, excerpt=excluded.excerpt, content=excluded.content,
               cover_image_url=excluded.cover_image_url, cover_image_ai=excluded.cover_image_ai, author_id=excluded.author_id, category_id=excluded.category_id,
               category_name=excluded.category_name, category_slug=excluded.category_slug,
               reading_minutes=excluded.reading_minutes, published_at=excluded.published_at, created_at=excluded.created_at, updated_at=excluded.updated_at`,
          ).bind(
            String(p.id), String(p.slug), p.title ?? "", p.excerpt ?? null, p.content ?? "",
            p.cover_image_url ?? null, p.cover_image_ai === true ? 1 : 0, p.author_id ?? null, p.category_id ?? null,
            p.category_name ?? null, p.category_slug ?? null,
            Math.max(1, Number(p.reading_minutes ?? 1) || 1),
            p.published_at ?? null, p.created_at ?? null, p.updated_at ?? null,
          ));
          if (batch.length) await env.DB.batch(batch);
        }
        return json({ backfilled: mapped.length });
      }

      return json({ error: "not_found" }, { status: 404 });
    } catch (err) {
      return json({ error: String(err && err.message ? err.message : err), path }, { status: 500 });
    }
  },
};
