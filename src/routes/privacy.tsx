import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Pixelabs.in" },
      { name: "description", content: "How Pixelabs.in collects, uses, stores, and protects your personal information." },
      { property: "og:title", content: "Privacy Policy — Pixelabs.in" },
      { property: "og:description", content: "How Pixelabs.in collects, uses, stores, and protects your personal information." },
      { property: "og:url", content: "https://web.pixelabs.in/privacy" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://web.pixelabs.in/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy" updated="September 13, 2026">
      <h2>1. What this policy covers</h2>
      <p>
        This Privacy Policy explains how Pixelabs.in collects, uses, stores, and
        protects your personal information when you visit or use our website at
        https://web.pixelabs.in. Pixelabs.in is a blogging and social publishing
        platform where users can read, write, publish posts, comment, react to
        content, follow other writers, and send direct messages.
      </p>

      <h2>2. Information we collect</h2>
      <ul>
        <li>
          <strong>Account data:</strong> Your email address, display name,
          username, avatar URL, bio, and profile creation date. This is provided
          by you during sign-up or pulled from your Google account if you sign in
          with Google.
        </li>
        <li>
          <strong>Content data:</strong> Posts, comments, reactions,
          bookmarks, reports you submit, uploaded images, and direct messages
          you send to other users.
        </li>
        <li>
          <strong>Ask AI conversations:</strong> Questions you type on the Ask
          AI page are sent to our AI provider (Groq) to generate an answer.
          These conversations are not stored on our servers — they remain in
          your browser for the session. If you raise a ticket from the Ask AI
          page, the chat transcript is attached to that ticket.
        </li>
        <li>
          <strong>Authentication data:</strong> Sign-in tokens, session tokens
          (JWTs), and one-time codes used to verify your identity. Passwords are
          hashed using bcrypt and never stored in plain text.
        </li>
        <li>
          <strong>Technical data:</strong> Basic device type, browser type, and
          pages visited. We collect this for analytics and abuse detection. We
          do not collect precise location data, IP addresses for tracking, or
          device fingerprints.
        </li>
        <li>
          <strong>Profile metadata:</strong> A "verified" badge status
          (admin-granted) and an "age-restricted" flag on your profile.
        </li>
      </ul>

      <h2>3. How we use your information</h2>
      <ul>
        <li>To create, secure, and manage your account.</li>
        <li>
          To display your posts, comments, reactions, and profile on
          Pixelabs.in.
        </li>
        <li>
          To send you transactional emails: sign-in codes, password resets,
          account confirmations, and important account notices.
        </li>
        <li>
          To detect abuse, spam, and violations of our Community Guidelines, and
          to keep Pixelabs.in safe.
        </li>
        <li>
          To enable direct messaging between users who follow each other
          (mutual followers only — see section 10 for details).
        </li>
        <li>
          To improve the platform's performance, security, and user experience.
        </li>
      </ul>

      <h2>4. Authentication methods</h2>
      <p>
        Pixelabs.in offers two sign-in methods:
      </p>
      <ul>
        <li>
          <strong>Email and password:</strong> You register with your email
          address and a password. Passwords are hashed using Supabase Auth's
          built-in bcrypt hashing.
        </li>
        <li>
          <strong>Google OAuth ("Sign in with Google"):</strong> When you choose
          this method, Google shares your email address, name, and profile
          picture with Pixelabs.in. Google's own Privacy Policy governs how
          Google processes your data. You can review Google's policy at
          https://policies.google.com/privacy.
        </li>
      </ul>
      <p>
        Both methods are powered by Supabase Auth. One-time sign-in codes (OTP)
        may be sent to your email for passwordless sign-in or password reset.
      </p>

      <h2>5. Bot protection (Cloudflare Turnstile)</h2>
      <p>
        Sign-in and sign-up forms use Cloudflare Turnstile to verify that you are
        a human, not a bot. Turnstile processes a captcha token on your device.
        Cloudflare's Privacy Policy applies to this processing and is available
        at https://www.cloudflare.com/privacypolicy/. Turnstile may set a cookie
        in your browser to function properly.
      </p>

      <h2>6. Email</h2>
      <p>
        Transactional emails (sign-in codes, password resets, confirmations,
        and account notices) are sent from our own domain. We do not send you
        marketing emails without your explicit consent. We do not share your
        email address with third parties for marketing purposes.
      </p>

      <h2>7. Cookies and local storage</h2>
      <p>
        We use cookies and your browser's local storage for the following
        purposes:
      </p>
      <ul>
        <li>To keep you signed in between visits.</li>
        <li>To remember your theme preference (dark or light mode).</li>
        <li>
          Cloudflare Turnstile may set a cookie to verify you are human (see
          section 5).
        </li>
      </ul>
      <p>
        We do not use third-party advertising cookies. We do not use tracking
        cookies for ad targeting. We do not share cookie data with advertising
        networks.
      </p>

      <h2>8. Third-party services we use</h2>
      <p>
        Pixelabs.in relies on the following third-party services to operate.
        Each service processes user data on our behalf as a data processor:
      </p>
      <ul>
        <li>
          <strong>Supabase (supabase.co):</strong> Provides the PostgreSQL
          database, user authentication, file storage for uploaded images, and
          real-time subscriptions. All user data — account information, posts,
          comments, messages, and uploaded images — is stored in Supabase's
          hosted PostgreSQL database. Supabase's Privacy Policy is available at
          https://supabase.com/privacy.
        </li>
        <li>
          <strong>Groq (groq.com):</strong> Provides the AI model that powers
          the Ask AI page. Your questions are processed on Groq's servers to
          generate answers, under their Services Agreement and Data Processing
          Addendum. Groq's Privacy Policy is available at
          https://groq.com/privacy.
        </li>
        <li>
          <strong>Sarvam AI (sarvam.ai):</strong> Provides speech-to-text and
          text-to-speech for voice input and spoken replies on the Ask AI page.
          Audio is processed on Sarvam's servers. Sarvam's Privacy Policy is
          available at https://sarvam.ai/privacy.
        </li>
        <li>
          <strong>Cloudflare Turnstile:</strong> Bot detection on authentication
          forms. Processes a captcha token to verify the user is human (see
          section 5).
        </li>
        <li>
          <strong>Google OAuth:</strong> Used for "Sign in with Google." Google
          shares your email, name, and profile picture with Pixelabs.in (see
          section 4).
        </li>
        <li>
          <strong>Azure Static Web Apps (Microsoft):</strong> Hosting provider
          for the Pixelabs.in website. Azure processes IP addresses and request
          logs to serve the website. Microsoft's Privacy Policy is available at
          https://privacy.microsoft.com/.
        </li>
        <li>
          <strong>Google Fonts:</strong> Used to load the Inter font for
          typography. Google may collect your IP address when fonts are loaded.
          Google Fonts Privacy Policy is covered by Google's general Privacy
          Policy at https://policies.google.com/privacy.
        </li>
        <li>
          <strong>Google Search Console:</strong> Used by the site owner to
          monitor search performance and indexing. This does not collect
          additional personal data from visitors beyond what Google already
          processes.
        </li>
      </ul>

      <h2>9. Data sharing</h2>
      <p>
        We share data only with the third-party service providers listed in
        section 8, and only to the extent necessary to operate Pixelabs.in.
        These providers are contractually bound to use your data solely to
        provide their services to us. We never sell your personal information to
        anyone. We do not share your data with advertisers or advertising
        networks. We may disclose data if legally required by law enforcement or
        a court order.
      </p>

      <h2>10. Public vs. private data</h2>
      <ul>
        <li>
          <strong>Public:</strong> Your display name, username, avatar, bio,
          posts, comments, reactions, and bookmarks are visible to anyone who
          visits Pixelabs.in — including visitors without an account.
        </li>
        <li>
          <strong>Private:</strong> Your email address, hashed password, direct
          messages, and authentication tokens are not public. Only you and
          authorized system processes can access these.
        </li>
        <li>
          <strong>Direct messages:</strong> Messages you send through the Chats
          feature are visible only to the participants of the conversation.
          Pixelabs.in administrators do not routinely read user messages.
        </li>
      </ul>

      <h3>Messaging privacy — who can message you</h3>
      <p>
        <strong>Only mutual followers can send direct messages to each other on
        Pixelabs.in.</strong> A mutual follower is someone you follow AND who
        follows you back. This means:
      </p>
      <ul>
        <li>
          <strong>Strangers cannot message you.</strong> Even if someone knows
          your username, they cannot send you a direct message unless you both
          follow each other.
        </li>
        <li>
          <strong>You control who can reach you.</strong> To stop someone from
          messaging you, simply unfollow them. Once you are no longer mutual
          followers, they cannot send you new messages.
        </li>
        <li>
          <strong>Your inbox is not open to everyone.</strong> Unlike some social
          platforms where any user can message any other user, Pixelabs.in
          requires a two-way follow relationship before messaging is enabled.
        </li>
        <li>
          <strong>Public keys are exchanged automatically.</strong> When you
          become mutual followers, encryption keys are exchanged in the
          background — no setup is needed from you.
        </li>
      </ul>
      <p>
        Please do not share anything in public posts or messages that you would
        not want to be visible to others.
      </p>

      <h2>11. Data retention</h2>
      <ul>
        <li>
          We keep your account data while your account is active.
        </li>
        <li>
          If you delete your account, we remove your profile, posts, comments,
          and uploaded images within a reasonable period.
        </li>
        <li>
          Direct messages may be retained for a limited period after account
          deletion for safety and abuse-prevention purposes, then permanently
          deleted.
        </li>
        <li>
          We may retain certain data if required by law or for ongoing legal
          proceedings.
        </li>
      </ul>

      <h2>12. Security measures</h2>
      <ul>
        <li>
          All data in transit is encrypted using HTTPS/TLS.
        </li>
        <li>
          Passwords are hashed using bcrypt via Supabase Auth. We never store
          passwords in plain text.
        </li>
        <li>
          The database uses Row-Level Security (RLS) policies so users can only
          access their own private data.
        </li>
        <li>
          Authentication tokens are short-lived JWT-based sessions.
        </li>
      </ul>
      <p>
        No system can guarantee perfect security. We encourage you to use a
        strong, unique password and keep your sign-in codes private.
      </p>

      <h2>13. Your rights</h2>
      <ul>
        <li>
          You can update your display name, username, avatar, and bio from your
          <strong> Profile</strong> page at any time.
        </li>
        <li>
          You can change your password from your <strong>Profile</strong> page.
        </li>
        <li>
          You can delete your account, which will remove your profile and
          content.
        </li>
        <li>
          To request a copy of your data or to request data deletion, email
          <strong>hello@pixelabs.in</strong>.
        </li>
      </ul>

      <h2>14. Children's privacy</h2>
      <p>
        Pixelabs.in is not directed at children under 13. We do not knowingly
        collect personal information from children under 13. If we learn that a
        child under 13 has registered an account, we will delete that account
        and its associated data.
      </p>

      <h2>15. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy from time to time. Material changes
        will be communicated in-app or by email. The "Last updated" date at the
        top of this page reflects the most recent revision.
      </p>

      <h2>16. Contact</h2>
      <p>
        Questions about your privacy or this policy? Email
        <strong>hello@pixelabs.in</strong>.
      </p>
    </LegalLayout>
  );
}
