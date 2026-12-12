import fs from "fs";
import crypto from "crypto";
const vars = [
  "SUPABASE_JWKS_URL",
  "SUPABASE_PROJECT_ID",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_URL",
  "TURNSTILE_SECRET",
  "VITE_SUPABASE_PROJECT_ID",
  "VITE_SUPABASE_PUBLISHABLE_KEY",
  "VITE_SUPABASE_URL",
  "VITE_CONTENT_URL",
  "SAFE_BROWSING_API_KEY",
  "WORKERS_AI_TOKEN",
  "CONTENT_SYNC_TOKEN",
];
// The edge worker (D1 cache) is fetched DIRECTLY by the browser from the
// custom domain content.pixelabs.in, which the page CSP already allows in
// connect-src. Kept as an explicit override so the value is visible in the
// repo rather than living only in a secret.
const OVERRIDES = { VITE_CONTENT_URL: "https://content.pixelabs.in" };
const value = (k) => OVERRIDES[k] || process.env[k] || "";
const lines = vars.map((k) => k + "=" + JSON.stringify(value(k)));
fs.writeFileSync(".env", lines.join(String.fromCharCode(10)) + String.fromCharCode(10));
vars.forEach((k) => {
  const v = value(k);
  console.log(
    "ENVCHK " +
      k +
      " len=" +
      v.length +
      " sha=" +
      crypto.createHash("sha256").update(v).digest("hex").slice(0, 12),
  );
});
console.log(
  ".env written: " + vars.filter((k) => value(k)).length + " of " + vars.length + " vars set",
);
