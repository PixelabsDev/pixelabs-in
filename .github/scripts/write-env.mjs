import fs from 'fs';
import crypto from 'crypto';
const vars = ['SUPABASE_JWKS_URL','SUPABASE_PROJECT_ID','SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_URL','TURNSTILE_SECRET','VITE_SUPABASE_PROJECT_ID','VITE_SUPABASE_PUBLISHABLE_KEY','VITE_SUPABASE_URL','VITE_CONTENT_URL'];
const lines = vars.map(k => k + '=' + JSON.stringify(process.env[k] || ''));
fs.writeFileSync('.env', lines.join(String.fromCharCode(10)) + String.fromCharCode(10));
vars.forEach(k => {
  const v = process.env[k] || '';
  console.log('ENVCHK ' + k + ' len=' + v.length + ' sha=' + crypto.createHash('sha256').update(v).digest('hex').slice(0, 12));
});
console.log('.env written: ' + vars.filter(k => process.env[k]).length + ' of ' + vars.length + ' vars set');
