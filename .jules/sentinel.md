## 2025-02-23 - Prevent Timing Attacks on Secrets
**Vulnerability:** Comparing API keys and secrets using standard string equality (`===`)
**Learning:** V8 engine optimizes string comparisons by returning `false` early when characters mismatch, which can be exploited by an attacker measuring response times to guess secrets character by character. Node.js `timingSafeEqual` is available but requires same-length buffers, so hashing both inputs first is a reliable way to make the comparison constant time.
**Prevention:** Use `crypto.timingSafeEqual` (with `createHash`) for any sensitive secret or key comparison instead of strict equality `===`.
