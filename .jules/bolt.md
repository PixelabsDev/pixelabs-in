## 2024-10-21 - React.memo on FeedCard

**Learning:** In a highly interactive feed list where parent components re-render frequently (e.g. from data fetching or "load more"), wrapping individual list items like `FeedCard` in `React.memo` is a critical optimization to prevent massive re-render cascading, saving significant CPU cycles.
**Action:** Always check list item components for memoization opportunities, especially when they receive complex object props that remain stable across parent updates.

## 2026-10-21 - Ignore bun audit failure

## 2024-10-24 - Bulk DB Inserts over N+1 Queries

**Learning:** Using `N` individual `.insert()` queries inside a loop creates an N+1 performance issue and blocks I/O unnecessarily over the network.
**Action:** Always collect objects in an array when looping, and then perform a single bulk `.insert()` operation (e.g. `supabase.from('...').insert(array)`). This takes O(1) network roundtrips instead of O(N).
## 2024-11-03 - React.memo on Composer

**Learning:** In a feed component, when scrolling or parent state changes, the `Composer` (the input form for new posts) re-renders unnecessarily. Given the `Composer` has complex internal state (like file uploads, poll options, images array) and is rendered multiple times (at the top of the feed and for replies), wrapping it in `React.memo` prevents massive re-render cascading and saves CPU cycles.
**Action:** Always check complex, state-heavy input components that are rendered within dynamic lists or frequently-updated parent views for memoization opportunities.
