import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy — Pixelabs.in" },
      { name: "description", content: "How Pixelabs.in collects, uses, stores, and protects your personal information." },
      { property: "og:title", content: "Privacy Policy — Pixelabs.in" },
      { property: "og:description", content: "How Pixelabs.in collects, uses, stores, and protects your personal information." },
      { property: "og:url", content: "https://www.pixelabs.in/privacy" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/privacy" }],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  return (
    <LegalLayout title="Privacy Policy" updated="June 28, 2026">
      <h2>1. What this policy covers</h2>
      <p>
        This policy explains how Pixelabs.in collects and uses your personal
        information when you visit the site or sign in.
      </p>

      <h2>2. Information we collect</h2>
      <ul>
        <li><strong>Account info:</strong> email address, display name, username, and avatar (if provided).</li>
        <li><strong>Content you create:</strong> posts, comments, reactions, reports, and uploaded images.</li>
        <li><strong>Authentication info:</strong> sign-in tokens and one-time codes used to verify it's really you.</li>
        <li><strong>Technical info:</strong> basic analytics such as device type, browser, and pages visited.</li>
      </ul>

      <h2>3. How we use your information</h2>
      <ul>
        <li>To create and secure your account.</li>
        <li>To display your posts, comments, and profile on the Service.</li>
        <li>To send you sign-in codes, password resets, and important account notices.</li>
        <li>To detect abuse, enforce our <a href="/guidelines">Community Guidelines</a>, and keep Pixelabs.in safe.</li>
      </ul>

      <h2>4. Email</h2>
      <p>
        Transactional emails (sign-in codes, password resets, confirmations) are
        sent from our own domain. We do not send you marketing emails without
        your consent.
      </p>

      <h2>5. Cookies and local storage</h2>
      <p>
        We use cookies and your browser's local storage to keep you signed in
        and to remember your theme preference. We don't use third-party
        advertising cookies.
      </p>

      <h2>6. Who we share your data with</h2>
      <p>
        We share data only with the service providers we use to operate
        Pixelabs.in (hosting, database, email delivery). They are contractually
        bound to use your data only to provide the service to us. We never
        sell your personal information.
      </p>

      <h2>7. Public content</h2>
      <p>
        Posts, comments, your display name, username and avatar are publicly
        visible to anyone who visits Pixelabs.in. Please don't share anything
        you wouldn't want to be public.
      </p>

      <h2>8. Data retention</h2>
      <p>
        We keep your account data while your account is active. If you delete
        your account, we remove your profile and content within a reasonable
        period, except where retention is required by law.
      </p>

      <h2>9. Your rights</h2>
      <p>
        You can update your profile, change your password, or delete your
        account from your <strong>Profile</strong> page. To request a copy of
        your data or its deletion, email <strong>hello@pixelabs.in</strong>.
      </p>

      <h2>10. Children</h2>
      <p>
        Pixelabs.in is not directed at children under 13, and we do not
        knowingly collect personal information from them.
      </p>

      <h2>11. Security</h2>
      <p>
        We use industry-standard safeguards — encryption in transit, row-level
        security on the database, and short-lived auth tokens. No service can
        guarantee perfect security, so please use a strong password and keep
        your sign-in codes private.
      </p>

      <h2>12. Changes</h2>
      <p>
        We may update this policy. Material changes will be communicated in-app
        or by email.
      </p>

      <h2>13. Contact</h2>
      <p>
        Questions about your privacy? Email <strong>hello@pixelabs.in</strong>.
      </p>
    </LegalLayout>
  );
}
