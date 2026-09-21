#!/bin/bash
set -e
# Work around nitro azure-swa runtime bugs (patch index.mjs):
#  1. new Request(url) gets a relative URL -> Node throws -> HTTP 500.
#  2. incoming request headers are dropped (breaks cookies/auth/SSR).
#  3. body: response.body is a ReadableStream, which Azure serialises as
#     "{}" -> every page renders as a blank white screen.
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
fs.writeFileSync(p, s);
console.log('Patched nitro azure-swa runtime (url, headers, body)');
PATCHJS
node /tmp/patch-swa.mjs
