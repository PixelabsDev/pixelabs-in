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

// ---------- 2. Find function IDs from server resolver manifest ----------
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
        const keyMatches = [...window.matchAll(/["']([^"']{1,200})["']\s*:\s*\{/g)];
        const lastKey = keyMatches[keyMatches.length - 1];
        if (lastKey) return { id: lastKey[1], file: f, functionName: m[1] };
      }
    }
  }
  return null;
}

const listMyTicketsFn = findFnId('listMyTickets');
const createFn = findFnId('createTicket');
console.log('listMyTickets:', listMyTicketsFn);
console.log('createTicket:', createFn);

// ---------- 3. AUTH TEST — mint a real token via admin API ----------
sep('AUTH TEST (real token)');
let realToken = null;
let testUserId = null;
try {
  const email = `diag-${Date.now()}@pixelabs.in`;
  const password = 'Diag-' + Math.random().toString(36).slice(2) + 'A9!';

  const createRes = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  const createData = await createRes.json().catch(() => ({}));
  testUserId = createData?.id ?? null;
  console.log('admin create user:', createRes.status, JSON.stringify({ id: testUserId, email }));

  const tokenRes = await fetch(`${process.env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  console.log('password grant:', tokenRes.status);
  realToken = tokenData.access_token ?? null;

  // If password grant is captcha-protected, mint a token via admin
  // generate_link (magiclink) + /auth/v1/verify instead.
  if (!realToken && testUserId) {
    try {
      const linkRes = await fetch(`${process.env.SUPABASE_URL}/auth/v1/admin/generate_link`, {
        method: 'POST',
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ type: 'magiclink', email }),
      });
      const linkData = await linkRes.json().catch(() => ({}));
      console.log('generate_link raw:', JSON.stringify(linkData).slice(0, 4000));
      const actionLink =
        linkData?.properties?.action_link ?? linkData?.action_link ?? null;
      const tokenHash =
        linkData?.properties?.token_hash ??
        linkData?.token_hash ??
        (actionLink?.match(/token_hash=([^&]+)/)?.[1] ?? null);
      const verifyType = actionLink?.match(/type=([^&]+)/)?.[1] ?? 'magiclink';
      console.log('generate_link:', linkRes.status, 'token_hash:', tokenHash ? 'yes' : 'no', 'verifyType:', verifyType);
      if (tokenHash) {
        const verifyRes = await fetch(`${process.env.SUPABASE_URL}/auth/v1/verify`, {
          method: 'POST',
          headers: {
            apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ type: verifyType, token_hash: tokenHash }),
        });
        const verifyData = await verifyRes.json().catch(() => ({}));
        console.log('verify (magiclink):', verifyRes.status);
        realToken = verifyData.access_token ?? null;
      }
    } catch (e) {
      console.log('generate_link path failed:', e.message);
    }
  }

  if (realToken) {
    const dec = (s) =>
      JSON.parse(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    const [h] = realToken.split('.');
    console.log('token header (alg/kid):', JSON.stringify(dec(h)));

    // Reproduce exactly what the (old) middleware does: getUser via the Auth server
    const userRes = await fetch(`${process.env.SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: process.env.SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${realToken}`,
      },
    });
    console.log('GET /auth/v1/user (old getUser path):', userRes.status, (await userRes.text()).slice(0, 220));

    // JWKS endpoints used by getClaims
    for (const jwksUrl of [
      `${process.env.SUPABASE_URL}/.well-known/jwks.json`,
      `${process.env.SUPABASE_URL}/auth/v1/jwks`,
    ]) {
      try {
        const jwksRes = await fetch(jwksUrl, {
          headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY },
        });
        console.log('JWKS', jwksUrl, jwksRes.status, (await jwksRes.text()).slice(0, 180));
      } catch (e) {
        console.log('JWKS', jwksUrl, 'failed:', e.message);
      }
    }
  } else {
    console.log('no token obtained:', JSON.stringify(tokenData).slice(0, 300));
  }
} catch (e) {
  console.log('auth test failed:', e.message);
}

// ---------- 4. LOCAL Azure SWA simulation via the patched handler ----------
sep('LOCAL AZURE SIMULATION');
try {
  const mod = await import(
    pathToFileURL(path.resolve('.output/server/server/index.mjs')).href
  );
  const handle = mod.handle ?? mod.default;
  if (typeof handle === 'function') {
    async function simulate(label, method, id, extraHeaders = {}, body) {
      const req = {
        method,
        headers: {
          'x-ms-original-url': `${ORIGIN}/_serverFn/${id}`,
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
        console.log(label, 'HANDLER THREW:', e && e.stack ? e.stack.slice(0, 500) : e);
        return;
      }
      const res = context.res ?? {};
      let bodyText = null;
      if (res.body != null) {
        bodyText = Buffer.isBuffer(res.body)
          ? res.body.toString('utf8')
          : typeof res.body === 'string'
            ? res.body
            : JSON.stringify(res.body);
      }
      console.log(
        '--- ' + label + ' ---\n' +
          JSON.stringify(
            {
              method,
              id,
              status: res.status,
              headers: res.headers,
              bodyFirst300: bodyText?.slice(0, 300) ?? null,
            },
            null,
            2,
          ),
      );
    }

    if (listMyTicketsFn && realToken) {
      await simulate(
        'local GET listMyTickets REAL-TOKEN (auth must PASS with getClaims fix)',
        'GET',
        listMyTicketsFn.id,
        { authorization: `Bearer ${realToken}` },
      );
    }
    if (listMyTicketsFn) {
      await simulate(
        'local GET listMyTickets bad-token (must fail Unauthorized)',
        'GET',
        listMyTicketsFn.id,
        { authorization: 'Bearer garbage.token.here' },
      );
    }
    if (listMyTicketsFn) {
      await simulate(
        'local GET listMyTickets no-auth (must fail Unauthorized)',
        'GET',
        listMyTicketsFn.id,
      );
    }
  } else {
    console.log('could not find handle() export in index.mjs');
  }
} catch (e) {
  console.log('local simulation failed to start:', e && e.stack ? e.stack.slice(0, 800) : e);
}

// ---------- 5. Cleanup the test user ----------
if (testUserId) {
  try {
    const del = await fetch(
      `${process.env.SUPABASE_URL}/auth/v1/admin/users/${testUserId}`,
      {
        method: 'DELETE',
        headers: {
          apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`,
        },
      },
    );
    console.log('cleanup: delete test user:', del.status);
  } catch (e) {
    console.log('cleanup failed:', e.message);
  }
}

sep('DONE');
console.log('Diagnostic complete.');
