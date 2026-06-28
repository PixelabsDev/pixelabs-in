# Plan: OTP login, dark mode, legal pages

Three independent additions. Existing password login, Google sign-in, and password reset stay exactly as they are.

## 1. Email OTP as an alternate sign-in option

Sign-in page (`/auth`) gets a small tab switcher at the top:

```text
[ Password ]   [ Email OTP ]
```

- **Password tab** — current form, unchanged (email + password, "Forgot password?", Google button above).
- **Email OTP tab** — two-step inline flow:
  1. User enters email → "Send code" → calls `supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } })`.
  2. UI swaps to a 6-digit code input (shadcn `InputOTP`) + "Verify & sign in" → calls `supabase.auth.verifyOtp({ email, token, type: 'email' })`.
  3. "Resend code" link with a 30s cooldown; "Use a different email" link to go back.

Only one method is active per attempt — never stacked on top of password (no 2FA-style double step). Signup flow stays password-based; OTP is sign-in only (`shouldCreateUser: false`) so unknown emails get a clear "no account found" error.

Backend: a new auth email template `email-otp.tsx` (branded like the recovery email — Pixelabs wordmark, warm orange, big monospace code, 10-minute expiry copy). The existing auth webhook at `/lovable/email/auth/webhook` already routes the `email` action type; we just add the new template + render case.

## 2. Dark mode (system-synced with manual toggle)

- Add a tiny `ThemeProvider` (`src/lib/theme.tsx`) that tracks `'light' | 'dark' | 'system'`, persists choice in `localStorage`, listens to `prefers-color-scheme` when set to `system`, and toggles the `dark` class on `<html>`.
- Initialize before paint via a small inline script in `src/routes/__root.tsx` head so there's no flash on first load / SSR.
- Add a sun/moon/auto toggle button in `Header.tsx` (cycles light → dark → system, icon reflects current state).
- Audit `src/styles.css` to ensure the existing `.dark` token block covers the surfaces in use; tighten any spots that hardcode neutral colors. Components already use semantic tokens (`bg-background`, `text-foreground`, etc.), so most of the app will Just Work.

## 3. Legal pages + community guidelines enforcement

Three new public routes drafted by Lovable AI with Pixelabs.in branding, then committed as static MDX-free TSX (plain prose, semantic HTML, table of contents, last-updated date):

- `/terms` — Terms of Service
- `/privacy` — Privacy Policy
- `/guidelines` — Community Guidelines

Drafts will be generated via the AI Gateway script (`google/gemini-3-flash-preview`) using a prompt that includes: site = Pixelabs.in (user-generated blog posts + comments), jurisdiction India, contact email (placeholder for user to fill), what data we collect (email, profile, posts, reactions, reports), and a clear "this is a starter template, please review with legal counsel" banner at the top of each page.

**Wiring:**
- New `Footer.tsx` component with links to all three pages + copyright, mounted in `__root.tsx`.
- Editor (`/new` and `/edit/$slug`) and Comments form get a small one-line notice under the submit button:
  *"By posting you agree to our [Community Guidelines](/guidelines)."*
- Existing `ReportDialog` already covers user reporting — no change needed.
- `head()` on each legal route: unique title + meta description, `robots: index,follow`.

## Technical details

**Files to create**
- `src/lib/email-templates/email-otp.tsx` + register in webhook switch
- `src/lib/theme.tsx` (provider + `useTheme` hook)
- `src/components/ThemeToggle.tsx`
- `src/components/Footer.tsx`
- `src/routes/terms.tsx`, `src/routes/privacy.tsx`, `src/routes/guidelines.tsx`

**Files to edit**
- `src/routes/auth.tsx` — add tabs + OTP flow (Password/Forgot/Signup paths untouched)
- `src/routes/__root.tsx` — pre-paint theme script, mount `ThemeProvider`, mount `Footer`
- `src/components/Header.tsx` — add `ThemeToggle`
- `src/routes/lovable/email/auth/webhook.ts` — handle `email` OTP action with new template
- `src/components/MarkdownEditor.tsx` and `src/components/Comments.tsx` — one-line guidelines notice
- `src/styles.css` — verify/extend `.dark` tokens if any gaps surface

**Out of scope (ask before adding)**
- AI moderation of posts/comments
- OTP for signup (signup stays password)
- Phone/SMS OTP
- Forcing existing users to re-accept terms (only new signups see it implicitly)

After approval I'll implement all three in one pass and then ask you to publish so the new OTP email template goes live.
