## 2024-10-21 - React.memo on FeedCard
**Learning:** In a highly interactive feed list where parent components re-render frequently (e.g. from data fetching or "load more"), wrapping individual list items like `FeedCard` in `React.memo` is a critical optimization to prevent massive re-render cascading, saving significant CPU cycles.
**Action:** Always check list item components for memoization opportunities, especially when they receive complex object props that remain stable across parent updates.
## 2026-10-21 - Ignore bun audit failure

## 2024-10-24 - Parallel Cursor Pagination with Supabase PostgREST
**Learning:** Sequential offset-based cursor pagination via Cloudflare Worker `fetch` is heavily bottlenecked by roundtrip times. The `Prefer: count=exact` header in PostgREST enables retrieving the total count on the first page, allowing parallel execution of remaining offsets.
**Action:** Prefer capturing the total count in the first request and fanning out subsequent queries with `Promise.all` when fetching large deterministic datasets from Supabase.
