import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";

export const Route = createFileRoute("/guidelines")({
  head: () => ({
    meta: [
      { title: "Community Guidelines — Pixelabs.in" },
      { name: "description", content: "What we expect from everyone who posts, comments, or reacts on Pixelabs.in." },
      { property: "og:title", content: "Community Guidelines — Pixelabs.in" },
      { property: "og:description", content: "What we expect from everyone who posts, comments, or reacts on Pixelabs.in." },
      { property: "og:url", content: "https://www.pixelabs.in/guidelines" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://www.pixelabs.in/guidelines" }],
  }),
  component: GuidelinesPage,
});

function GuidelinesPage() {
  return (
    <LegalLayout title="Community Guidelines" updated="June 28, 2026">
      <p>
        Pixelabs.in is a space for thoughtful writing and honest conversation.
        These guidelines apply to <strong>everything</strong> you publish on
        the platform — posts, comments, profile details, and any other content
        you contribute.
      </p>

      <h2>What we encourage</h2>
      <ul>
        <li>Original writing, original perspectives, original voice.</li>
        <li>Respectful disagreement — argue with the idea, not the person.</li>
        <li>Crediting sources and linking to the original where possible.</li>
        <li>Using the Report button to flag content that breaks the rules.</li>
      </ul>

      <h2>What's not allowed</h2>
      <ol>
        <li>
          <strong>Harassment and hate.</strong> No personal attacks, threats,
          slurs, or content that demeans people based on race, religion,
          caste, gender, sexual orientation, disability, or any other
          protected attribute.
        </li>
        <li>
          <strong>Illegal content.</strong> No content that violates Indian
          law or the laws of jurisdictions where Pixelabs.in is accessed.
        </li>
        <li>
          <strong>Sexual or violent content.</strong> No pornography, no
          sexual content involving minors, no graphic violence or gore.
        </li>
        <li>
          <strong>Misinformation and impersonation.</strong> Don't pose as
          someone else or knowingly publish false information that could
          cause harm.
        </li>
        <li>
          <strong>Spam and manipulation.</strong> No bulk posting, no fake
          engagement, no engagement-for-engagement schemes, no SEO link farms.
        </li>
        <li>
          <strong>Copyright and IP violations.</strong> Don't publish content
          you don't have the right to share.
        </li>
        <li>
          <strong>Privacy violations.</strong> Don't publish private personal
          information about others (doxxing) without their consent.
        </li>
        <li>
          <strong>Malware and exploits.</strong> No links, images, or scripts
          that compromise other users' devices or accounts.
        </li>
      </ol>

      <h2>How enforcement works</h2>
      <ul>
        <li>Anyone can report a post or comment using the <em>Report</em> button.</li>
        <li>We review reports and may remove content, hide it from public view, or warn the author.</li>
        <li>Repeat or severe violations can lead to temporary or permanent account suspension.</li>
        <li>We may act on serious safety issues even without a report.</li>
      </ul>

      <h2>If something happens to your content</h2>
      <p>
        If your post or comment is removed and you believe it was a mistake,
        email <strong>hello@pixelabs.in</strong> with a link to the content
        and a short explanation. We'll take another look.
      </p>

      <h2>Reporting safety concerns</h2>
      <p>
        For urgent safety concerns (threats of harm, content sexualising
        minors), email <strong>hello@pixelabs.in</strong> with "URGENT" in
        the subject. For everything else, please use the in-app Report
        button so we have the right context.
      </p>

      <p className="mt-8 text-sm text-muted-foreground">
        Thanks for helping keep Pixelabs.in a place worth coming back to.
      </p>
    </LegalLayout>
  );
}
