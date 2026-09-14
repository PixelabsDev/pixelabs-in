import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// embed-post — generates an embedding for a published post using
// Cloudflare Workers AI (bge-m3, multilingual, 1024 dims) and stores it
// in posts.embedding (pgvector). Used by the recommendation engine.
//
// Env required: WORKERS_AI_TOKEN (Cloudflare API token with Workers AI permission)
// Supabase built-ins: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY

const CF_ACCOUNT_ID = "9625fe01935fe2d1dd51d4165f237a99";
const CF_AI_URL = `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/ai/run/@cf/baai/bge-m3`;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const CF_TOKEN = Deno.env.get("WORKERS_AI_TOKEN") ?? "";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      "Content-Type": "application/json; charset=utf-8",
      "Connection": "keep-alive",
    },
  });
}

const serviceHeaders = {
  apikey: SERVICE_ROLE,
  Authorization: `Bearer ${SERVICE_ROLE}`,
};

// Clean up markdown/HTML so the embedding focuses on real text.
function embedText(title: string, excerpt: string | null, content: string): string {
  const strip = (s: string) =>
    s
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links -> text
      .replace(/<[^>]+>/g, " ") // html tags
      .replace(/[#*_>`~|]/g, " ") // markdown symbols
      .replace(/\s+/g, " ")
      .trim();
  const t = strip(title).slice(0, 200);
  const e = excerpt ? strip(excerpt).slice(0, 300) : "";
  const c = strip(content).slice(0, 1200);
  return [t, e, c].filter(Boolean).join(" · ");
}

async function callWorkersAI(texts: string[]): Promise<number[][]> {
  const res = await fetch(CF_AI_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${CF_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ text: texts }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.result?.data) {
    const detail = data?.errors?.[0]?.message ?? `HTTP ${res.status}`;
    throw new Error(`Workers AI error: ${detail}`);
  }
  return data.result.data as number[][];
}

async function getUserId(authHeader: string): Promise<string | null> {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: authHeader, apikey: ANON_KEY },
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user?.id ?? null;
}

async function isAdmin(userId: string): Promise<boolean> {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/user_roles?select=role&user_id=eq.${userId}&role=eq.admin`,
    { headers: serviceHeaders },
  );
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows.length > 0;
}

async function updateEmbedding(postId: string, vector: number[]) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/posts?id=eq.${postId}`, {
    method: "PATCH",
    headers: { ...serviceHeaders, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ embedding: vector }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Failed to save embedding: ${text.slice(0, 200)}`);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  if (!CF_TOKEN) {
    return json(
      {
        error:
          "embed-post is not configured yet (missing WORKERS_AI_TOKEN secret). Ask the admin to set it in Supabase → Edge Functions → Secrets.",
      },
      503,
    );
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const userId = await getUserId(authHeader);
    if (!userId) return json({ error: "Not authenticated" }, 401);

    const payload = await req.json().catch(() => ({}));
    const action = typeof payload?.action === "string" ? payload.action : "";

    // ---- Backfill: embed published posts that don't have embeddings yet (admin only) ----
    if (action === "backfill") {
      if (!(await isAdmin(userId))) return json({ error: "Admin only" }, 403);

      const r = await fetch(
        `${SUPABASE_URL}/rest/v1/posts?select=id,title,excerpt,content,published,is_private&or=(embedding.is.null)&order=created_at.asc&limit=25`,
        { headers: serviceHeaders },
      );
      const posts = await r.json().catch(() => []);
      if (!Array.isArray(posts) || posts.length === 0) {
        return json({ embedded: 0, message: "All posts already have embeddings." });
      }

      // Only published, public posts get embeddings (they are the recommendable ones)
      const eligible = posts.filter(
        (p: { published?: boolean; is_private?: boolean }) => p.published && !p.is_private,
      );
      if (eligible.length === 0) {
        return json({ embedded: 0, message: "No eligible posts without embeddings." });
      }

      const texts = eligible.map(
        (p: { title: string; excerpt: string | null; content: string | null }) =>
          embedText(p.title, p.excerpt, p.content ?? ""),
      );
      const vectors = await callWorkersAI(texts);

      let embedded = 0;
      for (let i = 0; i < eligible.length; i++) {
        try {
          await updateEmbedding(eligible[i].id, vectors[i]);
          embedded++;
        } catch {
          // continue with the rest
        }
      }
      return json({ embedded, of: eligible.length });
    }

    // ---- Default: embed one post (author or admin) ----
    const postId = typeof payload?.post_id === "string" ? payload.post_id : "";
    if (!postId) return json({ error: "post_id required" }, 400);

    const r = await fetch(
      `${SUPABASE_URL}/rest/v1/posts?select=id,author_id,title,excerpt,content&published=eq.true&id=eq.${postId}`,
      { headers: serviceHeaders },
    );
    const posts = await r.json().catch(() => []);
    const post = Array.isArray(posts) ? posts[0] : null;
    if (!post) return json({ error: "Published post not found" }, 404);

    if (post.author_id !== userId && !(await isAdmin(userId))) {
      return json({ error: "Only the author or an admin can embed this post" }, 403);
    }

    const text = embedText(post.title, post.excerpt, post.content ?? "");
    if (!text) return json({ error: "Post has no text content to embed" }, 400);

    const [vector] = await callWorkersAI([text]);
    await updateEmbedding(postId, vector);
    return json({ ok: true, dimensions: vector.length });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
