/**
 * pixelabs-content — /health status page
 *
 * Reports whether the content API's dependencies are reachable:
 *   - this worker itself
 *   - the D1 cache database
 *   - the Supabase REST API (source of truth)
 *   - the Ask AI edge function
 *   - the main website
 *
 * GET /health             → HTML status page (auto-refreshes every 60s)
 * GET /health?format=json → machine-readable JSON (HTTP 503 when anything is down)
 */

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

/** Runs an async check with a hard timeout so a hanging dependency can't hang the page. */
async function timed(fn, ms = 5000) {
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const detail = await fn(ctrl.signal);
    return { ok: true, detail, ms: Date.now() - started };
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    return {
      ok: false,
      detail: msg === "The operation was aborted" ? "Timed out" : msg,
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function healthResponse(request, env, url) {
  const checks = [];

  // 1. This worker
  checks.push({
    name: "Content API worker",
    status: "operational",
    detail: "Responding",
    ms: 0,
  });

  // 2. D1 cache database
  const d1 = await timed(async () => {
    await env.DB.prepare("select 1 as ok").first();
    return "Query OK";
  });
  checks.push({
    name: "Cache database (D1)",
    status: d1.ok ? "operational" : "down",
    detail: d1.detail,
    ms: d1.ms,
  });

  // 3. Supabase REST API (source of truth for every read path)
  const { SUPABASE_URL, SUPABASE_SERVICE_KEY } = env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
    checks.push({
      name: "Supabase API",
      status: "down",
      detail: "Missing SUPABASE_URL / SUPABASE_SERVICE_KEY",
      ms: null,
    });
  } else {
    const sb = await timed(async (signal) => {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/posts?select=id&limit=1`, {
        headers: {
          apikey: SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        },
        signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return `HTTP ${res.status}`;
    });
    checks.push({
      name: "Supabase API",
      status: sb.ok ? "operational" : "down",
      detail: sb.detail,
      ms: sb.ms,
    });
  }

  // 4. Ask AI edge function — any HTTP answer means it is deployed and reachable
  if (SUPABASE_URL) {
    const ai = await timed(async (signal) => {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/ask-ai`, {
        method: "GET",
        signal,
      });
      return `HTTP ${res.status}`;
    });
    checks.push({
      name: "Ask AI service",
      status: ai.ok ? "operational" : "down",
      detail: ai.detail,
      ms: ai.ms,
    });
  }

  // 5. Main website — any HTTP answer means it is reachable
  const site = await timed(async (signal) => {
    const res = await fetch("https://web.pixelabs.in/", {
      signal,
      redirect: "follow",
    });
    return `HTTP ${res.status}`;
  });
  checks.push({
    name: "Website (web.pixelabs.in)",
    status: site.ok ? "operational" : "down",
    detail: site.detail,
    ms: site.ms,
  });

  const anyDown = checks.some((c) => c.status === "down");
  const payload = {
    status: anyDown ? "down" : "operational",
    service: "Pixelabs content API",
    host: "content.pixelabs.in",
    checked_at: new Date().toISOString(),
    checks,
  };

  const wantsJson =
    url.searchParams.get("format") === "json" ||
    (request.headers.get("Accept") || "").includes("application/json");

  if (wantsJson) {
    return new Response(JSON.stringify(payload, null, 2), {
      status: anyDown ? 503 : 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        ...CORS,
      },
    });
  }

  return new Response(renderHtml(payload), {
    status: anyDown ? 503 : 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS,
    },
  });
}

function renderHtml(payload) {
  const ok = payload.status === "operational";
  const color = (s) => (s === "operational" ? "#22c55e" : s === "degraded" ? "#f59e0b" : "#ef4444");

  const rows = payload.checks
    .map(
      (c) => `
        <li>
          <span class="dot" style="background:${color(c.status)}"></span>
          <span class="name">${c.name}</span>
          <span class="detail">${c.detail}${c.ms != null ? ` · ${c.ms}ms` : ""}</span>
          <span class="badge" style="background:${color(c.status)}">${c.status}</span>
        </li>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>Pixelabs status — ${ok ? "operational" : "disruption"}</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 40px 16px; background: #0a0a0a; color: #e5e5e5;
    font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    display: flex; justify-content: center;
  }
  .wrap { width: 100%; max-width: 640px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: #8a8a8a; font-size: 13px; margin-bottom: 20px; }
  .overall {
    display: flex; align-items: center; gap: 10px; padding: 16px; margin-bottom: 20px;
    border: 1px solid #262626; border-radius: 12px; background: #111;
  }
  .overall .big { width: 12px; height: 12px; border-radius: 50%; flex: none; background: ${ok ? "#22c55e" : "#ef4444"}; }
  .overall strong { font-size: 16px; }
  ul { list-style: none; margin: 0; padding: 0; border: 1px solid #262626; border-radius: 12px; overflow: hidden; }
  li { display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: #111; border-bottom: 1px solid #1c1c1c; }
  li:last-child { border-bottom: none; }
  .dot { width: 9px; height: 9px; border-radius: 50%; flex: none; }
  .name { flex: 1; font-size: 14px; }
  .detail { color: #8a8a8a; font-size: 12px; }
  .badge { font-size: 11px; font-weight: 600; color: #0a0a0a; padding: 2px 8px; border-radius: 999px; }
  footer { margin-top: 18px; text-align: center; color: #6b6b6b; font-size: 12px; }
  a { color: #8ab4f8; }
</style>
</head>
<body>
  <div class="wrap">
    <h1>Pixelabs status</h1>
    <div class="sub">content.pixelabs.in · checked ${new Date(payload.checked_at).toUTCString()}</div>
    <div class="overall">
      <span class="big"></span>
      <strong>${ok ? "All systems operational" : "Service disruption detected"}</strong>
    </div>
    <ul>${rows}</ul>
    <footer>
      Machine-readable: <a href="?format=json">?format=json</a> · refreshes every 60s
    </footer>
  </div>
  <script>setTimeout(function () { location.reload(); }, 60000);</script>
</body>
</html>`;
}
