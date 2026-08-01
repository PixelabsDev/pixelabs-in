## Goal

Mobile PageSpeed 75 → 90+. LCP 4.9s aur baaki 4 red flags fix karna. Accessibility 100, CLS 0.001, SEO 100 already theek hain — unko chhedna nahi.

## Kya problem hai (verified)

- Storage me ek sample post image **1.4 MB PNG** hai, aur `cacheControl: max-age=3600` set hai. Yehi "Improve image delivery – 904 KiB" aur "Use efficient cache lifetimes" ki wajah hai.
- Google Fonts stylesheet `__root.tsx` me blocking `<link rel="stylesheet">` hai → "Render-blocking requests 710 ms" + LCP delay.
- "Reduce unused JavaScript 100 KiB" — home route ke saath aise components ship ho rahe hain jo pehle paint me chahiye hi nahi.

## Plan

### 1. Upload par image compression (sabse bada win)
Ek shared helper `src/lib/image-compress.ts` banana: browser me canvas se image ko max 1600px longest side tak resize karke WebP (quality ~0.82) me convert karega; already-small ya GIF files as-is jayengi.
Isko in sab upload paths me lagana:
- `src/components/Composer.tsx` (post images)
- `src/routes/_authenticated/new.tsx` (article cover)
- `src/components/MarkdownEditor.tsx` (inline images)
- profile avatar upload
Expected: 1.4 MB → ~120–200 KB per image.

### 2. Cache lifetime
Har upload call me `{ cacheControl: "31536000" }` pass karna, taaki naye assets 1 saal cache hon (abhi 1 ghanta).

### 3. Display-size images
`src/lib/image-url.ts` helper: signed storage URL ko `render/image/sign/...&width=…&quality=70` variant me badalna, plus `<img onError>` fallback original URL par. Build ke waqt ek live request se confirm karunga ki transform endpoint is project par enabled hai; agar nahi hai to sirf step 1+2 rahenge aur helper drop kar dunga (koi tooti hui image nahi).
Feed images ko `sizes`/`srcset` bhi denge taaki mobile chhota variant le.

### 4. Fonts unblock karna
`__root.tsx` me Google Fonts CSS ko non-blocking banana (preload + async swap) aur `font-display: swap` retain karna. Fallback system font stack pehle se `styles.css` me hai, isliye text turant paint hoga — 710 ms render-block hat jayega.

### 5. Unused JS trim
Home route ke bundle se non-critical cheezein `React.lazy` / dynamic import par shift karna: image lightbox portal, link preview, poll, push prompt. Pehla paint sirf feed cards + shell load karega.

### 6. Chhota fix saath me
Home page ke topic chips par jo hydration mismatch aa raha hai (category chips server/client par mismatch) usko bhi theek kar dunga — ye extra client re-render karwa raha hai.

## Verification

Build ke baad Playwright se home page load karke: transferred image bytes, render-blocking requests, aur console/hydration errors check karunga; phir aap live URL par PageSpeed dobara chala kar confirm kar sakte hain.

## Note

Purani upload ki hui images (jo already 1.4 MB hain) step 1 se chhoti nahi hongi — unke liye step 3 (on-the-fly resize) hi kaam karega. Agar wo endpoint enabled nahi nikla, to purani heavy images ko ek baar re-compress karne ka alag migration script bhi bana sakte hain — bataiye to plan me add kar dunga.
