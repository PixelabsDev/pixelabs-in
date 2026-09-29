import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service — Pixelabs.in" },
      { name: "description", content: "The terms that govern your use of Pixelabs.in — what you can post, how accounts work, and the limits of our service." },
      { property: "og:title", content: "Terms of Service — Pixelabs.in" },
      { property: "og:description", content: "The terms that govern your use of Pixelabs.in — what you can post, how accounts work, and our limits." },
      { property: "og:url", content: "https://web.pixelabs.in/terms" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://web.pixelabs.in/terms" }],
  }),
  component: TermsPage,
});

function TermsPage() {
  return (
    <LegalLayout title="Terms of Service" updated="September 29, 2026">
      <h2>1. Agreement</h2>
      <p>
        By creating an account or using Pixelabs.in ("the Service") you agree
        to these Terms of Service and our <a href="/privacy">Privacy Policy</a>.
        If you do not agree, please do not use the Service.
      </p>

      <h2>2. Who can use Pixelabs.in</h2>
      <p>
        You must be at least 13 years old to use Pixelabs.in. By using the
        Service, you confirm that the information you provide is accurate and
        that you are legally permitted to use it where you live.
      </p>

      <h2>3. Your account</h2>
      <p>
        You are responsible for the activity on your account and for keeping
        your password and sign-in codes secure. Notify us promptly if you
        suspect unauthorized access.
      </p>

      <h2>4. Your content</h2>
      <p>
        You own the posts, comments, images and other content you publish on
        Pixelabs.in ("Your Content"). By posting, you grant Pixelabs.in a
        worldwide, non-exclusive, royalty-free license to host, store, display,
        and distribute Your Content for the purpose of operating and promoting
        the Service.
      </p>
      <p>
        You are solely responsible for Your Content. You confirm you have the
        rights to publish it and that it does not violate any law, third-party
        rights, or our <a href="/guidelines">Community Guidelines</a>.
      </p>

      <h2>5. Acceptable use</h2>
      <p>
        Don't use Pixelabs.in to publish illegal content, harass others,
        impersonate someone, spam, distribute malware, scrape the Service at
        scale, or undermine the integrity of the platform. We may remove
        content or suspend accounts that violate these terms or our
        Community Guidelines.
      </p>

      <h2>6. Reporting and moderation</h2>
      <p>
        Anyone can report content that appears to violate our rules using the
        in-app Report button. We review reports and may remove content, warn
        users, or suspend accounts at our discretion.
      </p>

      <h2>7. Copyright and DMCA policy</h2>
      <p>
        Pixelabs.in respects intellectual property rights. We do not allow
        users to post content they do not have the rights to — including
        copyrighted text, images, audio, or video — and we remove such
        content when it is properly reported.
      </p>
      <h3>Filing a copyright complaint</h3>
      <p>
        If you believe content on Pixelabs.in infringes your copyright (or
        the copyright of someone you are authorised to represent), send a
        written notice to <strong>hello@pixelabs.in</strong> with the subject
        line "Copyright Takedown Request". Your notice should
        include:
      </p>
      <ol>
        <li>Identification of the original copyrighted work you own.</li>
        <li>The exact URL(s) of the allegedly infringing content on Pixelabs.in.</li>
        <li>Your full name, postal address, email address, and phone number.</li>
        <li>
          A statement that you have a good-faith belief that the use of the
          material is not authorised by the copyright owner, its agent, or
          the law.
        </li>
        <li>
          A statement, made under penalty of perjury, that the information
          in your notice is accurate and that you are the copyright owner or
          authorised to act on the owner's behalf.
        </li>
        <li>Your physical or electronic signature.</li>
      </ol>
      <h3>What happens next</h3>
      <p>
        We review complete notices and, where appropriate, remove or disable
        access to the reported material and inform the user who posted it.
        If you believe your content was removed by mistake or
        misidentification, you may send a counter-notice to the same email
        address explaining why. We may restore content after reviewing a
        valid counter-notice.
      </p>
      <p>
        Accounts that repeatedly infringe others' copyrights are terminated.
        Please note: knowingly submitting a false or misleading copyright
        complaint may expose you to liability for damages.
      </p>
      <p>
        This policy operates alongside our obligations as an intermediary
        under the Indian Information Technology Act, 2000 (including the
        IT Rules, 2011 and 2021) and the Copyright Act, 1957.
      </p>

      <h2>8. Termination</h2>
      <p>
        You can delete your account at any time from your profile. We may
        suspend or terminate your access to Pixelabs.in if you breach these
        terms or our Community Guidelines.
      </p>

      <h2>9. Disclaimers</h2>
      <p>
        Pixelabs.in is provided "as is" and "as available", without warranty
        of any kind. We do not guarantee that the Service will be uninterrupted,
        error-free, or that any specific content will remain available.
      </p>

      <h2>10. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, Pixelabs.in and its operators
        are not liable for any indirect, incidental, special, consequential,
        or punitive damages arising out of or related to your use of the
        Service.
      </p>

      <h2>11. Changes to these terms</h2>
      <p>
        We may update these terms from time to time. If we make material
        changes, we will let you know in-app or by email. Continued use of the
        Service after the changes take effect constitutes acceptance.
      </p>

      <h2>12. Governing law</h2>
      <p>
        These terms are governed by the laws of India. Any disputes will be
        subject to the exclusive jurisdiction of the competent courts in India.
      </p>

      <h2>13. Contact</h2>
      <p>
        Questions about these terms? Reach out at <strong>hello@pixelabs.in</strong>.
      </p>
    </LegalLayout>
  );
}
