# Plan: Support System + Admin Moderation

A four-part build. All pieces share a new `admin` role, a `support_tickets` table, and an in-app conversation thread so users never leave the site to talk to admins.

## 1. Public Support Page (`/support`)

A single dashboard where anyone can browse and signed-in users can post.

```text
/support
├── [ Ask a question ]  [ Pulse query ]  [ Delete my data ]
├── Filters: All · Open · Resolved · My tickets
└── List of public tickets (title, category, status, reply count, last activity)
```

- **Ticket types** (category enum): `question`, `bug`, `pulse`, `data_deletion`, `other`.
- **Visibility**: `question` and `bug` are public by default (transparency / FAQ). `pulse` and `data_deletion` are always private — visible only to the author and admins.
- **Ticket detail page** (`/support/$id`): shows the original message + threaded replies. Author and admins can post replies. Public viewers can read public threads but not reply.
- **Anonymous users** can read public tickets; posting requires sign-in (inline "Sign in to post" CTA, no redirect away).
- Each ticket has a stable status: `open` → `awaiting_user` → `resolved` (admin sets).

## 2. Admin Auth + Backend Dashboard (`/admin`)

- New `app_role` enum + `user_roles` table + `has_role()` security-definer function (standard pattern — roles never on `profiles`).
- New protected layout `src/routes/_authenticated/_admin/route.tsx` that gates the whole `/admin` subtree by calling `has_role(auth.uid(), 'admin')`. Non-admins get a 404-style "Not found".
- Bootstrapping: first admin is granted manually via a one-off migration insert against a confirmed email (we'll ask you which email to seed).

Dashboard sections (all under `/admin`):

```text
/admin
├── /admin                → overview (counts: open tickets, open reports, recent bans)
├── /admin/tickets        → all support tickets, filter by status/category, open detail to reply/resolve
├── /admin/reports        → existing reports table; reply, mark reviewed, link to offender
├── /admin/users          → search users, view profile, apply enforcement actions
└── /admin/posts          → moderation queue: recent + reported posts, delete inline
```

## 3. Moderation & Enforcement Actions

New `user_sanctions` table records every action (audit trail):

| field | meaning |
|---|---|
| `user_id` | target user |
| `type` | `temp_ban` · `perm_ban` · `age_restrict` · `warning` |
| `reason` | admin note |
| `expires_at` | nullable (perm bans / age restrict = null) |
| `created_by` | admin uid |
| `lifted_at` | nullable (admin can lift) |

- **Effect of a ban**: a `public.is_user_banned(uid)` helper returns true if any active sanction of type `temp_ban`/`perm_ban` exists. Existing RLS policies on `posts`, `comments`, reactions get an `AND NOT public.is_user_banned(auth.uid())` clause so banned users can still sign in and read but cannot write.
- **Age restriction**: sets `profiles.age_restricted = true`; posts/comments by that user get an "18+" badge and are hidden from logged-out / under-18 viewers (we already have no age gate, so this just hides them from anonymous browsing for now — fuller age-gate can come later).
- **Post deletion** from `/admin/posts` reuses the existing delete path but logs an entry to a new `moderation_log` table (who, what, when, why).
- **Report resolution**: existing `reports.status` field gets used (`open` → `actioned` / `dismissed`), plus an admin reply that emails the reporter and shows in their support thread.

## 4. Notifications — email out, replies in-app only

- When an admin replies on a ticket or takes an action against a user, the system enqueues an app email to the user using the existing queue (`/lovable/email/transactional/send`) with a new `support-reply.tsx` template (branded like the other emails). The email contains the reply preview + a deep link back to `/support/$id`. It explicitly says: *"Reply on the support page — replies to this email are not monitored."*
- A new dedicated mailbox-style address (`support-noreply@…`) is used as `replyTo` to discourage email replies. We do not ingest inbound mail.
- All user → admin and admin → user conversation happens in `support_ticket_replies` rows on the website. Email is purely a notification + audit trail (already logged in `email_send_log`).

## Technical details

**New tables (one migration)**
- `app_role` enum (`admin`, `moderator`, `user`)
- `user_roles` (user_id, role) + `has_role()` SECURITY DEFINER
- `support_tickets` (author_id, category, title, body, status, is_public, created_at, updated_at)
- `support_ticket_replies` (ticket_id, author_id, body, is_admin, created_at)
- `user_sanctions` (fields above)
- `moderation_log` (admin_id, action, target_type, target_id, reason, created_at)
- `profiles.age_restricted boolean default false`
- `is_user_banned(uuid)` SECURITY DEFINER helper
- RLS + GRANTs for every table (public read on public tickets, author + admin read on private, admin-only on sanctions/log)
- Existing posts/comments RLS extended with banned-user check

**New routes**
- `src/routes/support.tsx` (list + filters)
- `src/routes/support.$id.tsx` (detail + reply form)
- `src/routes/support.new.tsx` (ticket form, category picker)
- `src/routes/_authenticated/_admin/route.tsx` (admin gate)
- `src/routes/_authenticated/_admin/index.tsx` (overview)
- `src/routes/_authenticated/_admin/tickets.tsx` + `tickets.$id.tsx`
- `src/routes/_authenticated/_admin/reports.tsx`
- `src/routes/_authenticated/_admin/users.tsx`
- `src/routes/_authenticated/_admin/posts.tsx`

**New code**
- `src/lib/support.functions.ts` — create/list/reply/resolve server fns
- `src/lib/admin.functions.ts` — sanction, lift, delete-post, resolve-report, grant-role (all gated by `has_role` check inside handler)
- `src/lib/email-templates/support-reply.tsx` + register in template registry
- Footer link: "Support" → `/support`
- Header: small "Admin" link visible only when `useAuth` + role check returns admin

**Out of scope (ask before adding)**
- Inbound email parsing (replies via email)
- Moderator role with reduced powers (only `admin` for now)
- Hard age-gate / DOB collection
- Automated keyword/AI moderation
- Per-ticket notifications to subscribers other than the author
- Self-serve account deletion (deletion request goes through admin workflow)

## Questions before I build

1. **First admin email** — which email address should I grant `admin` to in the seed migration? (We'll need at least one to log into `/admin`.)
2. **Public vs private default** for `question` tickets — keep them public by default with a "make private" toggle, or default private with "make public"? I've assumed public-by-default above.

Reply with the answers and I'll implement all four parts in one pass.
