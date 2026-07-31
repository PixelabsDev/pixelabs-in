## Goal

Turn Pixelabs.in from a single-column blog into a unified platform: short-form posts **and** long-form articles under one profile, in a 3-column desktop shell that collapses to a mobile single column with bottom navigation. All existing security (Turnstile, RLS, admin, support) stays untouched.

## What exists today

- Long-form posts (`posts` + `categories`), comments, reactions, profiles, admin portal, support tickets, Turnstile-gated auth.
- Single-column feed at `/`, sticky top header, no follows, no short posts, no bookmarks/reposts, no notifications.

## What's missing (needs new backend)

Short posts, polls, follows, bookmarks, reposts, notifications, link previews.

---

## Phase 1 — Shell + short-form feed (this build)

**Layout**
- New app shell in `__root.tsx`: left nav (Home, Explore, Articles, Notifications, Bookmarks, Profile), center canvas, right sidebar (Trending topics, Featured articles, Suggested people).
- Under `lg`: single column + fixed bottom nav (Home, Explore, Compose, Notifications, Profile). Top header keeps logo, search, theme toggle, avatar.
- Design: warm neutral palette, 10–14px radii, hairline borders, existing light/dark tokens extended — no hardcoded colors.

**Backend**
- `notes` table (short posts): body text, optional images, author, visibility, timestamps, `parent_id` for replies, `promoted_post_id` when expanded to an article.
- `note_likes`, `bookmarks`, `reposts`, `follows` tables — each with GRANTs + RLS.
- Storage reuse: existing `post-images` bucket for note images.

**Feed**
- Center tabs: For You / Following / Articles. Unified feed merges notes and published articles into one ordered stream.
- Category chips (Stories, Ideas, Lifestyle, Technology, Business) filter the stream.
- Composer at top of feed: text box, image attach, "Write Article" button that opens the existing `/new` editor.
- Cards: note card (avatar, text, media, Like / Reply / Repost / Bookmark / Share) and article card (cover, title, excerpt, reading time, same action bar).

## Phase 2 — Interactivity & expansion

- Replies/threads on notes, repost with quote, bookmark page, notifications page fed by a `notifications` table + triggers.
- **Expand to Article**: button on your own note (or thread) creates a draft article in the Long-Form Studio pre-filled with the note text and thread replies.
- Polls: `polls` / `poll_votes` tables, poll composer option, live result bars.
- Link previews via a server function that fetches OG metadata.

## Phase 3 — Profiles & polish

- Profile with Posts / Articles / Replies / Bookmarks tabs, follow button, follower counts.
- Explore page: trending topics, suggested people, search across notes and articles.
- Motion polish, skeleton loaders, performance pass, SEO on all new public routes.

---

## Technical notes

- Data reads move to TanStack Query (`ensureQueryData` in loaders + `useSuspenseQuery`) instead of the current `useEffect` fetching.
- Every new public table ships with explicit GRANTs and RLS policies in the same migration; private notes stay visible to their author only, same rule already used for private posts.
- No changes to auth, Turnstile, email, MCP, or admin code paths.
- Feed merging done server-side via a Postgres view or RPC so pagination stays correct across both content types.

---

## Scope check

Phase 1 alone is a substantial build (new schema, new shell, new feed, new composer). I'll start there and ship it working before moving to Phase 2, unless you want a different order — e.g. layout redesign first with no new content types.
