## 2024-10-21 - React.memo on FeedCard
**Learning:** In a highly interactive feed list where parent components re-render frequently (e.g. from data fetching or "load more"), wrapping individual list items like `FeedCard` in `React.memo` is a critical optimization to prevent massive re-render cascading, saving significant CPU cycles.
**Action:** Always check list item components for memoization opportunities, especially when they receive complex object props that remain stable across parent updates.
## 2026-10-21 - Ignore bun audit failure
## 2024-10-22 - Extracted State from List Components
**Learning:** Placing text input state inside a parent list component causes the entire list to re-render on every keystroke, resulting in O(N) re-renders.
**Action:** Always extract input forms into separate components to isolate input state and prevent unnecessary parent re-renders.
