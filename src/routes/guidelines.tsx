import { createFileRoute } from "@tanstack/react-router";
import { LegalLayout } from "@/components/LegalLayout";

export const Route = createFileRoute("/guidelines")({
  head: () => ({
    meta: [
      { title: "Community Guidelines — Pixelabs.in" },
      {
        name: "description",
        content:
          "The rules for everyone who posts, comments, reacts, or sends messages on Pixelabs.in — what is welcome, what is removed, and how enforcement works.",
      },
      { property: "og:title", content: "Community Guidelines — Pixelabs.in" },
      {
        property: "og:description",
        content:
          "What is welcome on Pixelabs.in, what gets removed, and how we enforce the rules.",
      },
      { property: "og:url", content: "https://web.pixelabs.in/guidelines" },
      { name: "robots", content: "index,follow" },
    ],
    links: [{ rel: "canonical", href: "https://web.pixelabs.in/guidelines" }],
  }),
  component: GuidelinesPage,
});

function GuidelinesPage() {
  return (
    <LegalLayout title="Community Guidelines" updated="October 6, 2026">
      <p>
        Pixelabs.in is a place for thoughtful writing and honest conversation.
        These guidelines explain what is welcome here, what we remove, and what
        happens when someone breaks the rules. They are written to be read by a
        person, not to be argued with by a lawyer — but they are enforced.
      </p>
      <p>
        They apply to <strong>everything you contribute</strong>: posts, short
        notes, comments and replies, polls, your profile name, username, bio and
        avatar, images, cover art, links, direct messages, support messages, and
        reports. Where this page and our{" "}
        <a href="/terms">Terms of Service</a> overlap, both apply.
      </p>

      <h2>1. What we encourage</h2>
      <ul>
        <li>Original writing in your own voice — essays, notes, arguments, questions.</li>
        <li>Respectful disagreement: argue with the idea, not the person.</li>
        <li>Crediting sources and linking to the original where you can.</li>
        <li>Using the Report button when something looks wrong, instead of escalating in the comments.</li>
        <li>Being patient with people who are still learning a subject you know well.</li>
      </ul>

      <h2>2. Who these rules protect</h2>
      <p>
        Everyone using Pixelabs.in, including people who read without an account,
        people who are new to the platform, and people who are the subject of
        something written here. Being criticised is not a violation. Being
        threatened, degraded, exposed, or defrauded is.
      </p>

      <h2>3. Violence, threats and dangerous behaviour</h2>
      <ul>
        <li>
          <strong>No threats of violence</strong> against anyone, stated
          directly or implied, including vague threats and "jokes" that read as
          threats to the person receiving them.
        </li>
        <li>
          <strong>No incitement</strong> to harm a person or a group, and no
          glorifying or celebrating violence against people.
        </li>
        <li>
          <strong>No instructions for causing harm</strong> — weapons,
          explosives, dangerous chemicals, or methods of injuring people.
        </li>
        <li>
          <strong>No organised harm</strong> — recruiting for, fundraising for,
          or coordinating violent acts or violent groups.
        </li>
        <li>
          <strong>No content that endangers minors</strong> in any way,
          including encouraging risky challenges or contact with strangers.
        </li>
      </ul>

      <h2>4. Hate and harassment</h2>
      <ul>
        <li>
          <strong>No hate speech.</strong> Do not attack, dehumanise, or call
          for exclusion of people based on race, ethnicity, caste, religion,
          nationality, language, region, gender, gender identity, sexual
          orientation, disability, age, or serious illness.
        </li>
        <li>
          <strong>No harassment.</strong> No targeted insults, slurs,
          sexualised remarks, stalking, repeated unwanted contact after being
          asked to stop, or pile-ons — including organising others to attack
          someone.
        </li>
        <li>
          <strong>No abuse in private.</strong> Direct messages, replies, and
          support messages are held to the same standard as public posts.
        </li>
        <li>
          <strong>Criticism is allowed.</strong> Reviewing a company, a public
          figure's work, an idea, or another post is fine. Attacking the person
          behind it is not.
        </li>
      </ul>

      <h2>5. Sexual content and the protection of minors</h2>
      <ul>
        <li>
          <strong>Zero tolerance for anything that sexualises a minor</strong>{" "}
          — real, drawn, or AI-generated. This is reported to the authorities
          and the account is permanently removed. There are no warnings for
          this.
        </li>
        <li>No pornography, no explicit sexual imagery, and no sexual services or solicitation.</li>
        <li>
          No non-consensual sexual content: no intimate images of anyone
          without their consent, and no sexualised content about a private
          person.
        </li>
      </ul>

      <h2>6. Self-harm and eating disorders</h2>
      <p>
        We do not host content that encourages suicide, self-harm, or eating
        disorders, and we do not host instructions or "methods". Honest,
        first-person writing about mental health and recovery is welcome —
        content that promotes or coaches harm is not. If you are struggling,
        please talk to someone you trust or a qualified professional; if you
        need help finding support, write to{" "}
        <strong>hello@pixelabs.in</strong> and we will point you to resources.
      </p>

      <h2>7. Illegal activity and regulated goods</h2>
      <ul>
        <li>No content that violates Indian law or the law where you are.</li>
        <li>
          No selling, buying, or arranging: drugs, weapons, stolen goods,
          forged documents, hacking tools, or sexual services.
        </li>
        <li>
          No content that facilitates financial crime — fraud, money
          laundering, carding, or stolen data.
        </li>
        <li>
          No instructions for committing a crime, and no asking others to
          commit one on your behalf.
        </li>
      </ul>

      <h2>8. Fraud, scams and deceptive practices</h2>
      <ul>
        <li>
          No scams, phishing, fake giveaways, fake job or loan offers,
          investment schemes, or "guaranteed returns".
        </li>
        <li>
          No impersonating a company, brand, or official body to gain trust or
          money — including fake support accounts and fake verification.
        </li>
        <li>
          No undisclosed paid promotion presented as an ordinary post or as a
          personal recommendation.
        </li>
      </ul>

      <h2>9. Misinformation and manipulated media</h2>
      <ul>
        <li>
          Do not knowingly publish false information that could cause real harm
          — for example false health advice, fake emergency warnings, false
          claims about who won an election, or invented quotes attributed to
          real people.
        </li>
        <li>
          <strong>Disclose synthetic media.</strong> If an image, voice, or
          video was generated or edited with AI, say so. Do not use AI
          generation to depict a real person saying or doing something they did
          not do.
        </li>
        <li>
          Opinion, satire, and clearly-labelled speculation are fine. Presenting
          them as fact is not.
        </li>
      </ul>

      <h2>10. Privacy and personal information</h2>
      <ul>
        <li>
          <strong>No doxxing.</strong> Do not publish anyone's private
          information — home address, phone number, personal email, workplace,
          ID numbers, financial details, private photographs, or the location
          of a private individual.
        </li>
        <li>
          This applies to screenshots and to "public" figures' private details
          too. Public interest does not make someone's home address fair game.
        </li>
        <li>
          Do not share someone else's private messages or images without their
          consent.
        </li>
        <li>
          If you believe something here exposes you, use Report and email{" "}
          <strong>hello@pixelabs.in</strong> — we treat exposure reports as
          urgent.
        </li>
      </ul>

      <h2>11. Impersonation and account integrity</h2>
      <ul>
        <li>
          Do not pretend to be another person, a brand, or a Pixelabs
          representative. Parody is allowed only when it is obvious and clearly
          labelled.
        </li>
        <li>
          Do not create accounts to evade a suspension or ban, to inflate
          engagement, or to hold multiple identities for coordinated activity.
        </li>
        <li>Do not buy, sell, share, or transfer accounts.</li>
        <li>Do not misrepresent your affiliation, credentials, or expertise on a serious subject.</li>
      </ul>

      <h2>12. Spam, SEO content and inauthentic behaviour</h2>
      <p>
        Pixelabs.in is a place for writing, not a place to place links. The
        following is removed without warning, because it damages the platform
        for everyone who writes here honestly:
      </p>
      <ul>
        <li>
          <strong>SEO and link-building articles</strong> — content written to
          rank for a keyword, to promote a business, or to obtain a backlink
          rather than to inform a reader.
        </li>
        <li>
          <strong>Commercial and affiliate drops</strong> — posts whose real
          purpose is to sell a product or service, or to send readers to a shop
          or product page.
        </li>
        <li>
          <strong>Bulk and repetitive posting</strong> — the same or nearly the
          same content, cross-posted or repeated to get attention.
        </li>
        <li>
          <strong>Engagement manipulation</strong> — pods, "follow for follow",
          bought likes or followers, coordinated voting, or fake accounts.
        </li>
        <li>
          <strong>Automation</strong> — bots or scripts that post, comment,
          like, or follow.
        </li>
        <li>
          <strong>Copied content</strong> — publishing something written by
          someone else, or by a tool, as your own original work.
        </li>
        <li>
          <strong>Keyword stuffing, misleading titles, and cloaked links</strong>{" "}
          — titles or previews that do not match what the link or post actually
          contains.
        </li>
      </ul>
      <p>
        <strong>What is allowed:</strong> writing about your own work,
        including a link to your own portfolio, blog, repository, or article, as
        long as the post is genuinely useful to a reader on its own. Mentioning
        a product you use and like is fine. A page that exists only to carry a
        link is not.
      </p>

      <h2>13. Links, malware and unsafe content</h2>
      <ul>
        <li>No malware, spyware, ransomware, or links that install or download harmful files.</li>
        <li>
          No phishing pages, fake sign-in screens, or links designed to steal
          credentials, one-time codes, or payment details.
        </li>
        <li>
          No shortened or obfuscated links used to hide a destination, and no
          links whose visible text claims a different domain from the one it
          opens.
        </li>
        <li>
          We check outbound links against Google Safe Browsing and warn readers
          before they leave, but you remain responsible for what you share.
        </li>
      </ul>

      <h2>14. Copyright and intellectual property</h2>
      <ul>
        <li>Only publish text, images, audio, or video you created or have the right to share.</li>
        <li>
          Quote briefly, credit the source, and link to the original. Do not
          reproduce someone else's article or artwork in full.
        </li>
        <li>
          Use images you have a licence for. "Found on Google" is not a
          licence.
        </li>
        <li>
          Rights holders can send a takedown request as described in our{" "}
          <a href="/terms">Terms of Service</a>. Accounts that repeatedly
          infringe are removed.
        </li>
      </ul>

      <h2>15. AI-generated content</h2>
      <ul>
        <li>
          Using AI to help you write is allowed. Publishing unedited,
          mass-produced AI articles is not — that is spam, and it is treated as
          spam.
        </li>
        <li>
          Do not present AI output as a real person's words, real events, or
          real quotations.
        </li>
        <li>
          Do not use AI to fabricate evidence, credentials, reviews, or
          identities.
        </li>
      </ul>

      <h2>16. Sensitive subjects</h2>
      <ul>
        <li>
          <strong>Health:</strong> share experience freely, but do not give
          medical advice as if you were a clinician. Do not discourage people
          from seeking care.
        </li>
        <li>
          <strong>Money:</strong> no investment tips presented as guarantees,
          no get-rich-quick schemes, no unlicensed financial or legal advice.
        </li>
        <li>
          <strong>Crisis events:</strong> do not post unverified claims about
          casualties, missing people, or emergency instructions. Do not
          exploit a tragedy for engagement or sales.
        </li>
        <li>
          <strong>Elections and civic life:</strong> no false claims about
          voting procedures, results, or eligibility, and no content aimed at
          suppressing anyone's participation.
        </li>
      </ul>

      <h2>17. Using the platform fairly</h2>
      <ul>
        <li>Do not scrape, mirror, or bulk-download content or user data.</li>
        <li>Do not probe, overload, or attempt to bypass our security, rate limits, or access controls.</li>
        <li>Do not misuse the Report button, the support form, or the appeal process to harass anyone.</li>
        <li>Do not use the platform to build a contact list for unsolicited marketing.</li>
      </ul>

      <h2>18. Your content and your rights</h2>
      <p>
        You keep ownership of what you write. You give us the licence described
        in our <a href="/terms">Terms of Service</a> so we can store and display
        it. We do not sell your content. If we remove something, we may keep a
        record of it for safety, legal, and enforcement purposes, as described
        in our <a href="/privacy">Privacy Policy</a>.
      </p>

      <h2>19. How enforcement works</h2>
      <p>
        We combine automated checks with human review. Automated systems flag
        and can hide obviously abusive comments and links; reports from people
        are reviewed by us. Depending on what happened, and whether it has
        happened before, we may take any of these steps:
      </p>
      <ul>
        <li>
          <strong>Label</strong> the content, for example to add context or
          mark it as AI-generated.
        </li>
        <li>
          <strong>Hide</strong> it from public view, while the decision can
          still be appealed.
        </li>
        <li>
          <strong>Remove</strong> it, and notify the author.
        </li>
        <li>
          <strong>Restrict</strong> the account: no posting, no commenting, no
          messaging, for a fixed period.
        </li>
        <li>
          <strong>Suspend</strong> the account temporarily, or{" "}
          <strong>permanently remove</strong> it for severe or repeated
          violations.
        </li>
        <li>
          <strong>Report</strong> the matter to law enforcement where the law
          requires it or where there is a risk to life.
        </li>
      </ul>
      <p>
        Warnings and removals escalate. Serious violations — content
        sexualising minors, credible threats, organised fraud, doxxing with
        intent to harm — skip straight to permanent removal. We may also act
        without a report, and we may act before investigating fully where there
        is an immediate risk.
      </p>

      <h2>20. Appeals</h2>
      <p>
        If your content was removed or your account was restricted and you
        believe it was a mistake, email <strong>hello@pixelabs.in</strong> with
        a link to the content (or your username), a short explanation, and any
        context that helps. We will take another look and reply. Please do not
        create a new account to appeal — that is treated as evasion and makes
        the original decision final.
      </p>

      <h2>21. Reporting a problem</h2>
      <ul>
        <li>
          <strong>Everything non-urgent:</strong> use the in-app Report button
          on the post or comment. It gives us the context we need.
        </li>
        <li>
          <strong>Urgent safety issues</strong> — a credible threat of harm,
          content sexualising a minor, or someone in immediate danger — email{" "}
          <strong>hello@pixelabs.in</strong> with "URGENT" in the subject line.
        </li>
        <li>
          <strong>Your own safety:</strong> if you are in immediate danger,
          contact your local emergency services first.
        </li>
      </ul>

      <h2>22. Legal requests and law enforcement</h2>
      <p>
        We may disclose information to authorities when the law requires it or
        where it is necessary to prevent serious harm, as set out in our{" "}
        <a href="/privacy">Privacy Policy</a>. We review requests for validity
        and narrow scope before responding, and we aim to be transparent about
        them where we legally can.
      </p>

      <h2>23. Changes to these guidelines</h2>
      <p>
        We will update these guidelines as the platform grows. Material changes
        will be announced in-app, and the date at the top of this page will
        change. Continuing to use Pixelabs.in after an update means you accept
        the updated guidelines.
      </p>

      <h2>24. Contact</h2>
      <p>
        Questions, appeals, or reports: <strong>hello@pixelabs.in</strong>.
        Thanks for helping keep Pixelabs.in a place worth coming back to.
      </p>
    </LegalLayout>
  );
}
