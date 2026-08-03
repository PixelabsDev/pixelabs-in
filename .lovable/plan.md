# Cloudflare Caching / Cache Reserve Plan

## Current state
- Live site `pixelabs.in` responds with Cloudflare headers (`cf-ray`, `server: cloudflare`), but those come from **Lovable's own Cloudflare layer**, not the user's Cloudflare account.
- DNS lookup returns `185.158.133.1` (Lovable origin IP). This means the user's Cloudflare zone is in **DNS-only / grey-cloud mode**.
- **Cloudflare Cache Reserve** is enabled in the user's dashboard, but it shows **0 B stored** and **0 read/write operations** because it never receives the traffic to cache.

## Why Cache Reserve is not working
- Cache Reserve only stores cacheable responses when the zone is **proxied (orange cloud)**.
- In DNS-only mode, requests go directly to Lovable's origin, bypassing the user's Cloudflare account entirely, so Cache Reserve cannot see or store anything.
- Static assets (CSS, JS, images) are already heavily cached by Lovable's edge (`max-age=31536000, immutable`), but those are not being persisted in the user's Cache Reserve.

## Options to enable the user's Cloudflare caching
1. **Recommended: Enable Cloudflare proxy via CNAME-based verification in Lovable**
   - Disconnect the current domain in Lovable project settings.
   - Re-add the domain using **Advanced / CNAME verification** instead of A-record/IP verification.
   - In Cloudflare DNS, set the required CNAME(s) to **Proxied (orange cloud)**.
   - For the apex/root domain (`pixelabs.in`), use Cloudflare **CNAME flattening** or switch to `www.pixelabs.in` as the primary/custom domain to avoid apex-CNAME issues.
   - Once traffic flows through the user's Cloudflare zone, Cache Reserve, page rules, and other Cloudflare features will start working.

2. **Alternative: Keep current DNS-only setup and rely on Lovable's edge caching**
   - Static assets are already cached for 1 year.
   - HTML remains dynamic for auth/personalization.
   - Cache Reserve is effectively unused but the site still performs well.

## Risks to address if we proceed with option 1
- SSL/TLS mode in Cloudflare must be set to **Full (strict)** or compatible to avoid HTTPS loops/certificate errors.
- Lovable's origin must accept the proxied domain.
- A brief downtime window may occur while DNS updates propagate.
- Custom domain currently in use (`https://www.pixelabs.in` and `https://pixelabs.in`) must be re-verified.

## What I will do if you approve
- Inspect Lovable's current domain verification settings in the project.
- Check whether Cloudflare DNS records currently have an orange-cloud option for the required records.
- Draft the exact DNS changes needed for apex + www.
- Coordinate the disconnect/reconnect flow in Lovable to use CNAME verification.
- Verify after the switch that Cache Reserve begins recording storage and operations.
