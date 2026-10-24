## 2024-10-21 - React.memo on FeedCard
**Learning:** In a highly interactive feed list where parent components re-render frequently (e.g. from data fetching or "load more"), wrapping individual list items like `FeedCard` in `React.memo` is a critical optimization to prevent massive re-render cascading, saving significant CPU cycles.
**Action:** Always check list item components for memoization opportunities, especially when they receive complex object props that remain stable across parent updates.
## 2026-10-21 - Ignore bun audit failure
## 2026-10-24 - Supabase RPC Bulk Operations Return Types
**Learning:** When writing Supabase SQL migrations for bulk operations (like passing an array of `BIGINT` to `pgmq.delete`), you cannot just return the output of the batch function if it returns a `SETOF BIGINT` and your RPC is declared to return `BOOLEAN`.
**Action:** Use `PERFORM function_call()` and then `RETURN TRUE;` explicitly in the PL/pgSQL function to satisfy the `RETURNS BOOLEAN` declaration.

## 2026-10-24 - Package Manager Lockfile Mismatches
**Learning:** Running `bun install` can unintentionally downgrade or heavily modify the `bun.lock` file if there's an environment or version mismatch.
**Action:** Always check `git status` after package installs and `git restore bun.lock` to prevent committing massive, unintended lockfile churn.
