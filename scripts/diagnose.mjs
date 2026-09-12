import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ORIGIN = 'https://web.pixelabs.in';

function sep(title) {
  console.log('\n========== ' + title + ' ==========');
}

// ---------- 1. Load .env ----------
sep('ENV');
try {
  for (const line of fs.readFileSync('.env', 'utf8').split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  console.log(
    'env keys loaded:',
    Object.keys(process.env).filter((k) => /SUPABASE|TURNSTILE/.test(k)).join(', '),
  );
} catch (e) {
  console.log('no .env file:', e.message);
}

// ---------- 2. Find serverFn base path from client bundle ----------
sep('CLIENT BUNDLE SCAN');
let base = '/_serverFn/';
try {
  const assetsDir = '.output/public/assets';
  const files = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
  const hits = new Set();
  for (const f of files) {
    const t = fs.readFileSync(path.join(assetsDir, f), 'utf8');
    for (const m of t.matchAll(/["'](\/_serverFn[A-Za-z0-9_.\/-]*)["']/g)) {
      hits.add(m[1]);
    }
  }
  console.log('serverFn-ish strings in client bundle:', [...hits].slice(0, 10));
  for (const h of hits) if (h.endsWith('/')) base = h;
} catch (e) {
  console.log('client scan failed:', e.message);
}
console.log('serverFn base =', base);

// ---------- 3. Find function IDs from server resolver manifest ----------
sep('SERVER MANIFEST');
function findFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) findFiles(p, out);
    else if (e.name.endsWith('.mjs') || e.name.endsWith('.js')) out.push(p);
  }
  return out;
}
const serverFiles = findFiles('.output/server/server');

function findFnId(fnName) {
  for (const f of serverFiles) {
    let t;
    try {
      t = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    const re = /functionName\s*:\s*["']([^"']+)["']/g;
    for (const m of t.matchAll(re)) {
      if (m[1] === fnName || m[1].startsWith(fnName + '_')) {
        const start = Math.max(0, m.index - 500);
        const window = t.slice(start, m.index + 80);
        console.log('manifest context for ' + fnName + ':', JSON.stringify(window));
        const keyMatches = [...window.matchAll(/["']([^"']{1,200})["']\s*:\s*\{/g)];
        const lastKey = keyMatches[keyMatches.length - 1];
        if (lastKey) return { id: lastKey[1], file: f, functionName: m[1] };
      }
    }
  }
  return null;
}

const listFn = findFnId('listPublicTickets');
const createFn = findFnId('createTicket');
console.log('listPublicTickets:', listFn);
console.log('createTicket:', createFn);
if (!listFn || !createFn) {
  console.log('fallback: dumping all functionName entries found:');
  for (const f of serverFiles) {
    let t;
    try {
      t = fs.readFileSync(f, 'utf8');
    } catch {
      continue;
    }
    for (const m of t.matchAll(/functionName\s*:\s*["']([^"']+)["']/g)) {
      console.log('  functionName', m[1], 'in', f);
    }
  }
}

// ---------- 4. Build the seroval payload exactly like the browser does ----------
sep('SEROVAL PAYLOAD');
let createPayload = null;
try {
  const { toJSONAsync } = await import('seroval');
  const { getDefaultSerovalPlugins } = await import('@tanstack/start-client-core');
  const plugins = getDefaultSerovalPlugins();
  const data = {
    category: 'question',
    title: 'Diagnostic probe - please ignore',
    body: 'Diagnostic probe from CI (no deploy). Safe to ignore.',
    isPublic: false,
    turnstileToken: 'diagdiagdiag',
  };
  createPayload = JSON.stringify(await toJSONAsync({ data }, { plugins }));
  console.log('payload first 300 chars:', createPayload.slice(0, 300));
} catch (e) {
  console.log('payload build failed (falling back to plain JSON):', e.message);
  createPayload = JSON.stringify({
    data: {
      category: 'question',
      title: 'Diagnostic probe - please ignore',
      body: 'Diagnostic probe from CI (no deploy). Safe to ignore.',
      isPublic: false,
      turnstileToken: 'diagdiagdiag',
    },
  });
}

// ---------- 5. LOCAL Azure SWA simulation via the patched handler ----------
sep('LOCAL AZURE SIMULATION');
try {
  const mod = await import(
    pathToFileURL(path.resolve('.output/server/server/index.mjs')).href
  );
  console.log('index.mjs exports:', Object.keys(mod));
  const handle = mod.handle ?? mod.default;
  if (typeof handle === 'function') {
    async function simulate(label, method, id, extraHeaders = {}, body) {
      const req = {
        method,
        headers: {
          'x-ms-original-url': `${ORIGIN}${base}${id}`,
          'x-tsr-serverFn': 'true',
          accept: 'application/x-tss-framed, application/x-ndjson, application/json',
          'user-agent': 'diagnose-sim/1.0',
          'sec-fetch-site': 'same-origin',
          ...extraHeaders,
        },
        bufferBody: body ? Buffer.from(body) : undefined,
        rawBody: body,
        params: {},
        query: {},
      };
      const context = {};
      try {
        await handle(context, req);
      } catch (e) {
        console.log(label, 'HANDLER THREW:', e && e.stack ? e.stack.slice(0, 600) : e);
        return;
      }
      const res = context.res ?? {};
      let bodyText;
      if (res.body == null) bodyText = null;
      else if (Buffer.isBuffer(res.body)) bodyText = res.body.toString('utf8');
      else if (typeof res.body === 'string') bodyText = res.body;
      else bodyText = JSON.stringify(res.body);
      console.log(
        '--- ' + label + ' ---\n' +
          JSON.stringify(
            {
              method,
              id,
              status: res.status,
              headers: res.headers,
              bodyType: Buffer.isBuffer(res.body)
                ? 'Buffer'
                : typeof res.body,
              bodyLength: res.body?.length ?? bodyText?.length ?? 0,
              bodyFirst300: bodyText?.slice(0, 300) ?? null,
              cookieCount: res.cookies?.length ?? 0,
            },
            null,
            2,
          ),
      );
    }

    if (listFn) await simulate('local GET listPublicTickets (success path)', 'GET', listFn.id);
    if (createFn && createPayload) {
      await simulate(
        'local POST createTicket no-auth (error path)',
        'POST',
        createFn.id,
        { 'content-type': 'application/json' },
        createPayload,
      );
      await simulate(
        'local POST createTicket bad-token (error path after Supabase auth call)',
        'POST',
        createFn.id,
        { 'content-type': 'application/json', authorization: 'Bearer garbage.token.here' },
        createPayload,
      );
    }
  } else {
    console.log('could not find handle() export in index.mjs');
  }
} catch (e) {
  console.log('local simulation failed to start:', e && e.stack ? e.stack.slice(0, 1000) : e);
}

// ---------- 6. PRODUCTION probe (read-only / validation-only, nothing is written) ----------
sep('PRODUCTION PROBE');
async function probe(label, method, id, extraHeaders = {}, body) {
  const url = `${ORIGIN}${base}${id}`;
  try {
    const res = await fetch(url, {
      method,
      headers: {
        'x-tsr-serverFn': 'true',
        accept: 'application/x-tss-framed, application/x-ndjson, application/json',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36',
        ...extraHeaders,
      },
      body,
      redirect: 'manual',
    });
    const text = await res.text();
    console.log(
      '--- ' + label + ' ---\n' +
        JSON.stringify(
          {
            method,
            id,
            url,
            status: res.status,
            headers: Object.fromEntries(res.headers.entries()),
            bodyFirst300: text.slice(0, 300),
          },
          null,
          2,
        ),
    );
  } catch (e) {
    console.log(label, 'PROBE FAILED:', e.message);
  }
}

if (listFn) await probe('prod GET listPublicTickets (anon, read-only)', 'GET', listFn.id);

sep('DONE');
console.log('Diagnostic complete. (Production POST probes skipped - Cloudflare challenge blocks non-browser requests; local simulation above is the authoritative reproduction of the deployed server code.)');
