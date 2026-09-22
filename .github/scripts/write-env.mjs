import fs from 'fs';
import crypto from 'crypto';
const vars = ['SUPABASE_JWKS_URL','SUPABASE_PROJECT_ID','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_URL','TURNSTILE_SECRET','VITE_SUPABASE_PROJECT_ID','VITE_SUPABASE_PUBLISHABLE_KEY','VITE_SUPABASE_URL','VITE_CONTENT_URL'];
// The edge worker (D1 cache) is read by the site's server-side relay, whose
// datacenter traffic to the custom domain content.pixelabs.in is blocked by
// the zone's bot filter (403). The worker's workers.dev hostname is not
// behind the zone firewall, so all app traffic (relay reads + sync calls)
// uses it instead. Public URL - no secret material.
const OVERRIDES = { VITE_CONTENT_URL: 'https://pixelabs-content.akhileshsingh65804.workers.dev' };
const value = (k) => OVERRIDES[k] || process.env[k] || '';
const lines = vars.map(k => k + '=' + JSON.stringify(value(k)));
fs.writeFileSync('.env', lines.join(String.fromCharCode(10)) + String.fromCharCode(10));
vars.forEach(k => {
  const v = value(k);
  console.log('ENVCHK ' + k + ' len=' + v.length + ' sha=' + crypto.createHash('sha256').update(v).digest('hex').slice(0, 12));
});
console.log('.env written: ' + vars.filter(k => value(k)).length + ' of ' + vars.length + ' vars set');
