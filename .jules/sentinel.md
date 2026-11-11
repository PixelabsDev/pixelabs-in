## 2024-05-18 - [Fix timing attack in workers/content/worker.js]
**Vulnerability:** A timing attack vulnerability where the `SYNC_TOKEN` was being compared to the authorization header or query parameter using a direct string comparison `===`.
**Learning:** Cloudflare Workers might not have direct access to `node:crypto` imports easily. String comparisons for sensitive tokens should use the Web Crypto API (`crypto.subtle.digest`) to hash and compare `ArrayBuffer` values instead.
**Prevention:** Use timing-safe comparisons for sensitive tokens in edge environments.
