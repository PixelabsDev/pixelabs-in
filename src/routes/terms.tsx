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
    <LegalLayout title="Terms of Service" updated="October 6, 2026">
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
      <p>You agree not to use Pixelabs.in to:</p>
      <ul>
        <li>
          publish content that is illegal where you are, or that breaches our{" "}
          <a href="/guidelines">Community Guidelines</a>;
        </li>
        <li>harass, threaten, defame, degrade, or expose other people;</li>
        <li>impersonate any person, brand, or Pixelabs representative;</li>
        <li>
          post spam, SEO or link-building articles, affiliate or product links,
          or any content whose real purpose is to promote a business rather
          than to inform a reader;
        </li>
        <li>
          distribute malware or phishing pages, or share links designed to
          deceive;
        </li>
        <li>scrape, mirror, or bulk-download the Service or its user data;</li>
        <li>
          probe, overload, or attempt to bypass our security, rate limits, or
          access controls;
        </li>
        <li>
          run bots or automation, or hold multiple accounts to evade a
          suspension;
        </li>
        <li>manipulate engagement, ranking, or the recommendation feed.</li>
      </ul>
      <p>
        We may remove content, restrict features, or suspend or terminate
        accounts that breach these terms or our Community Guidelines, as
        described in sections 7 and 8.
      </p>

      <h2>6. Spam, commercial content and links</h2>
      <p>
        Pixelabs.in is a publishing platform, not an advertising or
        link-building service. Posts must be original writing published in good
        faith. Content whose primary purpose is to promote a product, service,
        brand, or website — including SEO articles, guest posts written to
        obtain a backlink, and affiliate or product links — is not permitted
        and may be removed without notice.
      </p>
      <p>
        Linking to your own work, portfolio, or source material is allowed
        where the post stands on its own and the link is relevant to the
        reader. We may mark outbound links in user content as nofollow, and
        we may strip unsafe or deceptive links or show them behind a warning.
        Repeated commercial or spam posting is grounds for permanent removal.
      </p>

      <h2>7. Reporting, moderation and enforcement</h2>
      <p>
        Anyone can report content using the in-app Report button. We combine
        automated checks — which can flag or hide clearly abusive comments and
        unsafe links — with review by us. We may, at our discretion and without
        prior notice: label content, hide it from public view, remove it,
        restrict an account's features, suspend an account temporarily, or
        permanently remove an account.
      </p>
      <p>
        Enforcement escalates with severity and repetition. Severe violations —
        content that sexualises minors, credible threats of violence, organised
        fraud, or doxxing intended to cause harm — result in immediate
        permanent removal. Where the law requires it, or where there is a risk
        to life, we may report the matter to the authorities.
      </p>

      <h2>8. Appeals</h2>
      <p>
        If we removed your content or restricted your account and you believe
        the decision was a mistake, email <strong>hello@pixelabs.in</strong>{" "}
        with a link to the content or your username and a short explanation. We
        will look at the decision again and reply. Creating a new account to
        get around a suspension is treated as evasion and makes the original
        decision final.
      </p>

      <h2>9. Copyright and DMCA policy</h2>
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

      <h2>10. Termination</h2>
      <p>
        You can delete your account at any time from your profile. We may
        suspend or terminate your access to Pixelabs.in if you breach these
        terms or our Community Guidelines, and we may remove content that
        breaches them. If you believe a decision was wrong, you can appeal it
        as described in section 8.
      </p>

      <h2>11. Disclaimers</h2>
      <p>
        Pixelabs.in is provided "as is" and "as available", without warranty
        of any kind. We do not guarantee that the Service will be uninterrupted,
        error-free, or that any specific content will remain available.
      </p>
      <p>
        Content on Pixelabs.in is written by its users, not by us. We do not
        endorse it and we do not verify every claim or link. Follow external
        links at your own risk: we check them against Google Safe Browsing and
        warn you before you leave, but we cannot guarantee what a third-party
        site does.
      </p>

      <h2>12. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, Pixelabs.in and its operators
        are not liable for any indirect, incidental, special, consequential,
        or punitive damages arising out of or related to your use of the
        Service.
      </p>

      <h2>13. Changes to these terms</h2>
      <p>
        We may update these terms from time to time. If we make material
        changes, we will let you know in-app or by email. Continued use of the
        Service after the changes take effect constitutes acceptance.
      </p>

      <h2>14. Governing law</h2>
      <p>
        These terms are governed by the laws of India. Any disputes will be
        subject to the exclusive jurisdiction of the competent courts in India.
      </p>

      <h2>15. Contact</h2>
      <p>
        Questions about these terms? Reach out at <strong>hello@pixelabs.in</strong>.
      </p>
    </LegalLayout>
  );
}
