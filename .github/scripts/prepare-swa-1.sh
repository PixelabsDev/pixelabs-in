#!/bin/bash
set -e
# Nitro generates a staticwebapp.config.json at the repo root during the build.
# The build OVERWRITES the repo's committed staticwebapp.config.json, so route
# fixes must be applied here (after the build), not in the committed file.
node -e "
  const fs = require('fs');
  const cfg = JSON.parse(fs.readFileSync('staticwebapp.config.json', 'utf8'));
  cfg.routes = cfg.routes || [];
  const appMethods = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
  cfg.routes.unshift(
    { route: '/_serverFn/*', rewrite: '/api/server', methods: appMethods },
    { route: '/api/v1/*', rewrite: '/api/server', methods: appMethods },
    { route: '/api/media/*', rewrite: '/api/server', methods: appMethods },
    { route: '/api/public/*', rewrite: '/api/server', methods: appMethods },
    { route: '/lovable/*', rewrite: '/api/server', methods: appMethods },
    { route: '/mcp', rewrite: '/api/server', methods: appMethods },
    { route: '/.mcp/*', rewrite: '/api/server', methods: appMethods },
    { route: '/assets/*', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } }
  );
  fs.writeFileSync('.output/public/staticwebapp.config.json', JSON.stringify(cfg, null, 2));
"
# Rename functions folder to match rewrite target /api/server
mv .output/server/functions .output/server/server
