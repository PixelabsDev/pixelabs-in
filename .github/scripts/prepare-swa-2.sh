#!/bin/bash
set -e
# Work around nitro azure-swa runtime bugs (patch index.mjs):
#  1. new Request(url) gets a relative URL -> Node throws -> HTTP 500.
#  2. incoming request headers are dropped (breaks cookies/auth/SSR).
#  3. body: response.body is a ReadableStream, which Azure serialises as
#     "{}" -> every page renders as a blank white screen.
#  4. Azure app settings are empty on a freshly recreated SWA, so the
#     runtime env (SSR Supabase access, OTP verify, Turnstile) comes from
#     the .env shipped inside the function package: env-boot.mjs (written
#     by prepare-swa-3.sh) is imported first so process.env is filled
#     before any other module of the server runs.
cat > /tmp/patch-swa.mjs << 'PATCHJS'
import fs from 'node:fs';
const p = '.output/server/server/index.mjs';
let s = fs.readFileSync(p, 'utf8');
const apply = (from, to) => {
  if (!s.includes(from)) { console.error('FATAL: patch target missing -> ' + from); process.exit(1); }
  s = s.replace(from, to);
};
apply('new Request(url,', 'new Request(new URL(url, "https://web.pixelabs.in"),');
apply(
  'body: req.bufferBody ?? req.rawBody',
  'headers: req.headers, body: (req.method && req.method !== "GET" && req.method !== "HEAD") ? (req.bufferBody ?? req.rawBody) : undefined'
);
apply(
  'body: response.body,',
  'body: Buffer.from(await response.arrayBuffer()),'
);
s = "import './env-boot.mjs';\n" + s;
fs.writeFileSync(p, s);
console.log('Patched nitro azure-swa runtime (url, headers, body, env-boot)');
PATCHJS
node /tmp/patch-swa.mjs
