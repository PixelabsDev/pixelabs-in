## 2024-10-21 - React.memo on FeedCard

**Learning:** In a highly interactive feed list where parent components re-render frequently (e.g. from data fetching or "load more"), wrapping individual list items like `FeedCard` in `React.memo` is a critical optimization to prevent massive re-render cascading, saving significant CPU cycles.
**Action:** Always check list item components for memoization opportunities, especially when they receive complex object props that remain stable across parent updates.

## 2026-10-21 - Ignore bun audit failure

## 2024-10-24 - Bulk DB Inserts over N+1 Queries

**Learning:** Using `N` individual `.insert()` queries inside a loop creates an N+1 performance issue and blocks I/O unnecessarily over the network.
**Action:** Always collect objects in an array when looping, and then perform a single bulk `.insert()` operation (e.g. `supabase.from('...').insert(array)`). This takes O(1) network roundtrips instead of O(N).

## 2025-05-18 - Passing Inline Object Literals to React.memo() Defeats Standard Memoization

**Learning:** Pure display components that receive data via props (like the `profile` object in `Avatar.tsx`) are often passed inline object literals by parent components (e.g. `profile={{ display_name: user.email }}`). Standard `React.memo()` performs a shallow comparison, so passing a new inline object on every render defeats memoization and causes unnecessary re-renders.
**Action:** When wrapping components in `React.memo()` that are likely to receive inline object literals as props, always provide a custom equality function to perform a deep comparison of the object's properties.

## 2024-11-11 - Global Shared State for Common Hooks

**Learning:** The `useAuth` hook previously initialized an individual `supabase.auth.onAuthStateChange` subscription and fetched `getSession` on every component that mounted it. Since auth context is widely needed across UI elements, this created an N+1 performance and network bottleneck across the app.
**Action:** Use a singleton pattern combined with `useSyncExternalStore` for highly-reused contextual hooks (like Auth) to maintain a single source of truth, minimizing redundant listener overhead and duplicated network calls.
