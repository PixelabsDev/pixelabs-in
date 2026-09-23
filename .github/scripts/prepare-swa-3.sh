#!/bin/bash
set -e
# Also patch ALL other .mjs files in the server directory for the same body
# stream bug. Server function RPC calls go through these files and their
# body: response.body also needs Buffer conversion. IMPORTANT: only patch
# body:response.body — NOT new Request(url,) — that pattern in h3 internals
# is for a different purpose and patching it breaks the router.
cat > /tmp/patch-all-swa.mjs << 'PATCHALL'
import fs from 'node:fs';
import path from 'node:path';

function patchFile(filePath) {
  let s = fs.readFileSync(filePath, 'utf8');
  let changed = false;

  if (s.includes('body: response.body,')) {
    s = s.replaceAll('body: response.body,', 'body: Buffer.from(await response.arrayBuffer()),');
    changed = true;
  }
  if (s.includes('body: response.body')) {
    s = s.replaceAll('body: response.body', 'body: Buffer.from(await response.arrayBuffer())');
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(filePath, s);
    console.log('Patched: ' + filePath);
  }
}

function walk(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath);
    } else if (entry.name.endsWith('.mjs') && entry.name !== 'index.mjs') {
      patchFile(fullPath);
    }
  }
}

walk('.output/server');
console.log('Done patching all server .mjs files (body only, not Request)');
PATCHALL
node /tmp/patch-all-swa.mjs

# Runtime env bootstrap. The recreated Static Web App has no application
# settings, so server-side code (SSR Supabase queries, OTP verify,
# Turnstile) has no runtime environment. Fix: ship the .env (written from
# GitHub Secrets by write-env.mjs) inside the function package and load it
# via env-boot.mjs, which prepare-swa-2.sh makes the first import of
# index.mjs — so process.env is filled before any other module runs.
# Existing app settings (if ever set in Azure) always take precedence.
cat > .output/server/server/env-boot.mjs << 'ENVBOOT'
import fs from 'node:fs';
try {
  const t = fs.readFileSync(new URL('../.env', import.meta.url), 'utf8');
  for (const line of t.split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      try { process.env[m[1]] = JSON.parse(m[2]); } catch { process.env[m[1]] = m[2]; }
    }
  }
  console.log('env-boot: runtime env loaded from function package .env');
} catch { /* no .env in package — rely on platform app settings instead */ }
ENVBOOT
cp .env .output/server/.env

# Function app root package.json (ESM).
cat > .output/server/package.json << 'PKGJSON'
{
  "name": "nitro-server",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=20.0.0" }
}
PKGJSON

# Ensure index.html exists (Azure SWA requires it)
if [ ! -f ".output/public/index.html" ] || [ ! -s ".output/public/index.html" ]; then
  echo '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Pixelabs</title></head><body><div id="root"></div></body></html>' > .output/public/index.html
fi

echo "=== staticwebapp.config.json ==="
cat .output/public/staticwebapp.config.json
echo ""
echo "=== .output/server/ contents ==="
ls -la .output/server/
echo ""
echo "=== function.json ==="
cat .output/server/server/function.json
