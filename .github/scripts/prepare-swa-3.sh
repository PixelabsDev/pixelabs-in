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
