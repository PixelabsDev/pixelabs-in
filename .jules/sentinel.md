## 2023-10-23 - XSS via dynamically built CSS text in React `<style>`\n**Vulnerability:** `dangerouslySetInnerHTML` was used in `src/components/ui/chart.tsx` to construct `<style>` tags with potentially unbounded input, exposing a Cross-Site Scripting (XSS) vulnerability. \n**Learning:** React 19 handles style blocks nicely with `children` interpolation by correctly rendering dynamic output without parsing it as HTML, whereas `dangerouslySetInnerHTML` injects exactly what you pass in, bypassing DOM escaping.\n**Prevention:** Avoid `dangerouslySetInnerHTML` for inline styles or any dynamic text content; prefer using the native curly brace interpolation in React.

## 2023-10-23 - Predictable unique slugs using Math.random
**Vulnerability:** Weak random number generation using `Math.random` to append a uniqueness stamp in `src/lib/slug.ts`.
**Learning:** `Math.random` is predictable and not cryptographically secure, and shouldn't be used for elements that require uniqueness (like slugs) to avoid collision or ID guessing.
**Prevention:** Use a secure library like `nanoid` to generate unpredictable uniqueness identifiers.
