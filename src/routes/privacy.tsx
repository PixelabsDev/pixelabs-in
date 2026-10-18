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
    <LegalLayout title="Privacy Policy" updated="October 3, 2026">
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
          <strong>Content embeddings:</strong> When you publish a post, the
          title and text of the post are processed by Cloudflare Workers AI to
          generate a numerical representation (embedding). This is used solely
          to power the "For You" recommendation feed. Embeddings are derived
          from public post content only — direct messages and private posts are
          never used for recommendations.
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
          To personalize your "For You" feed: posts you like, bookmark, or
          repost are used to recommend similar public posts to you. This
          processing happens in our database using the content embeddings
          described in section 2.
        </li>
        <li>
          To improve the platform's performance, security, and user experience.
        </li>
      </ul>

      <h2>4. Authentication methods</h2>
      <p>
        Pixelabs.in offers these sign-in methods:
      </p>
      <ul>
        <li>
          <strong>Email and password:</strong> You register with your email
          address and a password. Passwords are hashed using Supabase Auth's
          built-in bcrypt hashing.
        </li>
        <li>
          <strong>GitHub sign-in:</strong> When you use this method, GitHub
          shares your email address, name, username, and profile picture with
          Pixelabs.in. Your GitHub password is never shared with us. You can
          revoke access at any time from your GitHub account settings
          (Settings → Applications → Authorized OAuth Apps).
        </li>
        <li>
          <strong>Google sign-in:</strong> When you use this method, Google
          shares your email address, name, and profile picture with
          Pixelabs.in.
        </li>
      </ul>
      <p>
        Both methods are powered by Supabase Auth. One-time sign-in codes (OTP)
        may be sent to your email for passwordless sign-in or password reset.
      </p>

      <h2>5. Bot protection (Cloudflare Turnstile)</h2>
      <p>
        Sign-in and sign-up forms use Cloudflare Turnstile to verify that you are
        human. Turnstile processes a token in your browser to detect bots.
        Cloudflare's Privacy Policy applies to this processing and is available
        at https://www.cloudflare.com/privacypolicy/. Turnstile may set a cookie
        in your browser for this purpose.
      </p>

      <h2>6. Email</h2>
      <p>
        Transactional emails (sign-in codes, password resets, confirmations,
        and account notices) are sent from our own domain. We do not send you
        marketing emails without your explicit consent. We do not share your
        email address with third parties for marketing purposes.
      </p>

      <h2 id="cookies">7. Cookies and local storage</h2>
      <p>
        We use cookies and your browser's local storage for the following
        purposes:
      </p>
      <ul>
        <li>
          <strong>Authentication:</strong> Session tokens that keep you signed
          in. These are stored in your browser and removed when you sign out.
        </li>
        <li>
          <strong>Preferences:</strong> Theme (light/dark mode) and interface
          settings.
        </li>
        <li>
          <strong>Message encryption keys:</strong> Your end-to-end encryption
          key pair is generated in your browser and stored in local storage. It
          never leaves your device.
        </li>
        <li>
          Cloudflare Turnstile may set a cookie to verify you are human (see
          section 5).
        </li>
      </ul>
      <p>
        You can control or delete cookies through your browser settings.
        Blocking cookies may affect how parts of Pixelabs.in work.
      </p>

      <h2>8. Third-party services we use</h2>
      <p>
        Pixelabs.in relies on the following third-party services to operate.
        Each service processes user data on our behalf as a data processor:
      </p>
      <ul>
        <li>
          <strong>Supabase (supabase.co):</strong> Provides the PostgreSQL
          database, user authentication, edge functions, and real-time
          subscriptions. All structured user data — account information, posts,
          comments, and message metadata — is stored in Supabase's hosted
          PostgreSQL database. Supabase's Privacy Policy is available at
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
          <strong>Groq (groq.com):</strong> Processes speech-to-text and
          text-to-speech for voice input and spoken replies on the Ask AI page.
          Audio and text are processed on Groq's servers under their Services
          Agreement and Data Processing Addendum. Groq's Privacy Policy is
          available at https://groq.com/privacy.
        </li>
        <li>
          <strong>Cloudflare R2 (cloudflare.com):</strong> Provides object
          storage for uploaded images (post covers and post images) and
          encrypted direct-message attachments. DM attachments are
          end-to-end encrypted — Cloudflare stores only the encrypted file and
          cannot read the contents. Cloudflare's Privacy Policy is available at
          https://www.cloudflare.com/privacypolicy/.
        </li>
        <li>
          <strong>Cloudflare Workers AI:</strong> Generates numerical
          embeddings from published post text to power the recommendation
          feed (see section 2). Only public post content is processed — never
          direct messages or private posts. Cloudflare's Privacy Policy is
          available at https://www.cloudflare.com/privacypolicy/.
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
          <strong>GitHub OAuth:</strong> Used for "Sign in with GitHub." GitHub
          shares your email, name, username, and profile picture with
          Pixelabs.in (see section 4).
        </li>
        <li>
          <strong>Azure Static Web Apps (Microsoft):</strong> Hosting provider
          for the Pixelabs.in website. Azure processes IP addresses and request
          logs to serve the website. Microsoft's Privacy Policy is available at
          https://privacy.microsoft.com/.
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
        anyone. We may disclose data if legally required by law enforcement or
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
          <strong>Account data:</strong> Retained for as long as your account is
          active. When you delete your account, your profile information,
          posts, comments, and reactions are permanently deleted from our
          database.
        </li>
        <li>
          <strong>Direct messages:</strong> Direct messages may be retained for
          a limited period after account deletion for safety and dispute
          resolution purposes, then permanently deleted.
        </li>
        <li>
          <strong>Backups:</strong> We may retain encrypted backups of user data
          for up to 30 days for disaster recovery purposes.
        </li>
        <li>
          We may retain certain data if required by law or for ongoing legal
          proceedings.
        </li>
      </ul>

      <h2>12. Security measures</h2>
      <ul>
        <li>
          <strong>Password protection:</strong> Passwords are hashed using
          bcrypt via Supabase Auth. We never store passwords in plain text.
        </li>
        <li>
          <strong>End-to-end encryption:</strong> Direct messages between
          mutual followers are end-to-end encrypted (E2EE) using public-key
          cryptography (ECDH P-256). Message contents cannot be read by
          Pixelabs.in administrators, Supabase, or any third party — only the
          participants of the conversation hold the decryption keys.
        </li>
        <li>
          <strong>Transport encryption:</strong> All traffic between your
          browser and Pixelabs.in is encrypted using HTTPS (TLS 1.2+).
        </li>
        <li>
          <strong>Access controls:</strong> Database-level security policies
          (RLS) restrict which users can read or modify which rows of data.
        </li>
      </ul>

      <h2>13. Your rights</h2>
      <p>
        Depending on your jurisdiction, you may have the right to:
      </p>
      <ul>
        <li>Access the personal data we hold about you.</li>
        <li>Correct inaccurate personal data.</li>
        <li>Delete your account and associated data.</li>
        <li>Object to or restrict certain processing of your data.</li>
        <li>Data portability — receive a copy of your data in a portable format.</li>
      </ul>
      <p>
        To exercise any of these rights, email us at hello@pixelabs.in. We will
        respond within 30 days.
      </p>

      <h2>14. Children's privacy</h2>
      <p>
        Pixelabs.in is not intended for children under 13. We do not knowingly
        collect personal information from children under 13. If we learn that a
        child under 13 has created an account, we will delete that account and
        associated data.
      </p>

      <h2>15. Changes to this policy</h2>
      <p>
        We may update this Privacy Policy from time to time to reflect changes
        in our practices or legal requirements. Material changes will be
        communicated in-app or by email. The "Last updated" date at the top of
        this page indicates when the policy was last revised.
      </p>

      <h2>16. Contact</h2>
      <p>
        Questions about your privacy or this policy? Email
        hello@pixelabs.in — we're happy to help.
      </p>
    </LegalLayout>
  );
}
