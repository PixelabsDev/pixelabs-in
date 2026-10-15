/**
 * Curated, public product knowledge for Ask AI.
 *
 * Keep this list limited to facts verified in the public app/docs. Never add
 * user generated content, profiles, tickets, analytics, organization records,
 * private API output, or secrets here. This static index avoids querying user
 * data or sending it to an embedding provider.
 */
export type SiteKnowledgeEntry = {
  title: string;
  path: string;
  keywords: string[];
  content: string;
};

export const SITE_KNOWLEDGE: SiteKnowledgeEntry[] = [
  {
    title: "Pixelabs overview and navigation",
    path: "/",
    keywords: [
      "pixelabs",
      "website",
      "site",
      "home",
      "feed",
      "navigation",
      "menu",
      "app",
      "platform",
      "kya",
      "kahan",
    ],
    content:
      "Pixelabs is a social publishing platform for articles and short notes, with discovery, follows, reactions, bookmarks, messaging, and support. The main navigation includes Home/feed, Search/Explore, People, Write, Chats, Alerts, and your profile. Which items appear can depend on screen size and sign-in state.",
  },
  {
    title: "Sign in, sign up, and password recovery",
    path: "/auth",
    keywords: [
      "sign",
      "login",
      "log in",
      "account",
      "password",
      "forgot",
      "reset",
      "email",
      "google",
      "github",
      "otp",
      "code",
      "verification",
      "captcha",
      "turnstile",
      "signin",
      "signup",
    ],
    content:
      "Sign in or create an account from /auth. The app supports email and password, a one-time email code, Google, and GitHub sign-in. Sign-in forms use a human-verification challenge. Use the forgot-password option on the sign-in page to request a reset email; password reset continues at /reset-password. Never share your password or one-time code with anyone, including Ask AI.",
  },
  {
    title: "Create, edit, and publish content",
    path: "/new",
    keywords: [
      "write",
      "post",
      "article",
      "publish",
      "draft",
      "edit",
      "content",
      "image",
      "photo",
      "tag",
      "category",
      "markdown",
      "html",
      "create",
      "note",
      "story",
    ],
    content:
      "After signing in, use Write (+) or /new to create a post. The editor supports article content and image uploads; available post options include tags/categories and polls. Open one of your published posts and choose its edit action to update it. Short notes are also supported. Do not assume an unpublished draft is saved unless the app confirms it.",
  },
  {
    title: "Feed, reactions, reposts, bookmarks, and comments",
    path: "/",
    keywords: [
      "like",
      "react",
      "comment",
      "reply",
      "repost",
      "share",
      "bookmark",
      "save",
      "feed",
      "follow",
      "unfollow",
      "remove",
      "delete",
      "poll",
      "vote",
    ],
    content:
      "You can react to and comment on published posts, repost them, and save them to Bookmarks. Use the same action again or its undo/remove action to reverse a reaction, repost, or bookmark. You can delete your own comments. Polls can be added to supported content and users can vote in them. Public content visibility follows the app's privacy controls and community rules.",
  },
  {
    title: "Search, Explore, and People directory",
    path: "/search",
    keywords: [
      "search",
      "find",
      "explore",
      "discover",
      "people",
      "user",
      "writer",
      "author",
      "category",
      "tag",
      "topic",
      "directory",
    ],
    content:
      "Use Search/Explore to find published posts and browse topics, categories, or tags. Use People to find writers and follow them. A profile page at /u/username shows the public profile and content that its visibility settings allow. Search results and public profiles are not proof that a person has verified a claim about themselves.",
  },
  {
    title: "Profile and account settings",
    path: "/profile",
    keywords: [
      "profile",
      "username",
      "display name",
      "avatar",
      "bio",
      "settings",
      "change",
      "password",
      "account",
      "delete",
      "deletion",
      "email",
    ],
    content:
      "Signed-in users can manage display name, username, avatar, and bio from /profile, and change their password there. The current profile screen does not provide a self-service account deletion control; for account deletion or other account-specific help, contact the team through /support. Never send passwords, reset links, or authentication codes in a support ticket or chat.",
  },
  {
    title: "Private messages, attachments, and calls",
    path: "/messages",
    keywords: [
      "chat",
      "chats",
      "message",
      "dm",
      "private",
      "encrypted",
      "encryption",
      "mutual",
      "follow",
      "attachment",
      "file",
      "image",
      "voice",
      "video",
      "call",
      "audio",
      "camera",
    ],
    content:
      "Chats are available to signed-in users who mutually follow each other. Direct messages and attachments are end-to-end encrypted on users' devices. One-to-one voice and video calls are available from a conversation; call availability can depend on browser and device support. Do not paste private messages or encryption keys into Ask AI or support requests. Ask AI cannot view or recover chat contents.",
  },
  {
    title: "Alerts and push notifications",
    path: "/notifications",
    keywords: [
      "alert",
      "notification",
      "push",
      "email",
      "bell",
      "follow",
      "reply",
      "like",
      "repost",
      "support",
    ],
    content:
      "The Alerts/Notifications page shows account activity such as follows and interactions, plus relevant support updates. Push notifications are optional and depend on browser/device permission and support. Manage notification permission in the browser or device settings; Pixelabs cannot override a permission you denied.",
  },
  {
    title: "Support tickets and getting help",
    path: "/support",
    keywords: [
      "help",
      "support",
      "ticket",
      "bug",
      "problem",
      "issue",
      "contact",
      "report",
      "team",
      "feature",
      "request",
      "complaint",
      "data",
      "delete",
      "deletion",
    ],
    content:
      "For a bug, account-specific issue, abuse report, data request, or feature request, use /support and choose Raise a ticket (or open /support/new). Do not include passwords, one-time codes, private messages, or payment credentials. Ask AI cannot read or update a user's tickets. Only question and bug tickets can be public, and they are private unless the author opts into public visibility. Pulse and data-deletion tickets are private.",
  },
  {
    title: "Community guidelines and reporting",
    path: "/guidelines",
    keywords: [
      "guidelines",
      "rules",
      "moderation",
      "report",
      "abuse",
      "harassment",
      "spam",
      "safety",
      "ban",
      "suspend",
      "content",
    ],
    content:
      "Read /guidelines for rules on acceptable content, reporting, and moderation. Use the Report action on content to flag a concern for review. Ask AI does not decide enforcement actions and cannot see the status of a report; contact Support for account-specific follow-up.",
  },
  {
    title: "Privacy policy, terms, and cookies",
    path: "/privacy",
    keywords: [
      "privacy",
      "data",
      "personal",
      "cookies",
      "analytics",
      "tracking",
      "terms",
      "legal",
      "organization",
      "security",
      "retention",
    ],
    content:
      "Read /privacy for how Pixelabs handles data and cookies, and /terms for the service terms. Ask AI's product guidance is not legal advice. Do not infer that Pixelabs or its AI can access a user's private data just because a user is signed in; this assistant receives the conversation submitted to it and curated public product guidance only.",
  },
  {
    title: "Ask AI voice input and spoken answers",
    path: "/ask-ai",
    keywords: [
      "ask ai",
      "assistant",
      "voice",
      "microphone",
      "speech",
      "speak",
      "audio",
      "record",
      "transcription",
    ],
    content:
      "Ask AI is available to signed-in users. The chat supports voice input where the browser and microphone permissions allow it, and spoken responses where the device supports playback. Use typed chat if voice features are unavailable. Ask AI can explain public Pixelabs features but cannot inspect another user's account, private messages, or organization data.",
  },
];

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "can",
  "do",
  "for",
  "from",
  "how",
  "i",
  "in",
  "is",
  "it",
  "me",
  "my",
  "of",
  "on",
  "or",
  "please",
  "the",
  "this",
  "to",
  "what",
  "where",
  "with",
  "you",
  "your",
  "hai",
  "hain",
  "he",
  "ho",
  "hota",
  "ka",
  "ke",
  "ki",
  "ko",
  "kya",
  "mein",
  "me",
  "mujhe",
  "par",
  "se",
  "tha",
  "the",
  "tum",
  "tumhe",
  "ye",
  "yah",
]);

const QUERY_SYNONYMS: Record<string, string[]> = {
  खाता: ["account"],
  अकाउंट: ["account"],
  लॉगिन: ["login", "sign"],
  साइन: ["sign", "login"],
  पासवर्ड: ["password"],
  भूल: ["forgot"],
  रीसेट: ["reset"],
  ईमेल: ["email"],
  मेल: ["email"],
  प्रोफ़ाइल: ["profile"],
  प्रोफाइल: ["profile"],
  नाम: ["name", "username"],
  यूज़रनेम: ["username"],
  पोस्ट: ["post"],
  लेख: ["article"],
  लिखना: ["write"],
  लिखें: ["write"],
  तस्वीर: ["image", "photo"],
  खोज: ["search", "find"],
  ढूंढ: ["search", "find"],
  लोग: ["people", "user"],
  मैसेज: ["message", "chat"],
  संदेश: ["message", "chat"],
  चैट: ["chat"],
  निजी: ["private", "privacy"],
  गोपनीयता: ["privacy"],
  सुरक्षा: ["security", "encrypted"],
  कॉल: ["call", "voice", "video"],
  कॉलिंग: ["call"],
  टिकट: ["ticket", "support"],
  सहायता: ["support", "help"],
  मदद: ["help", "support"],
  समस्या: ["problem", "issue", "bug"],
  बग: ["bug"],
  डिलीट: ["delete", "deletion"],
  हटाना: ["delete", "remove"],
  सूचना: ["notification", "alert"],
  नोटिफिकेशन: ["notification", "alert"],
  बुकमार्क: ["bookmark"],
  लाइक: ["like", "react"],
  फॉलो: ["follow"],
  रिपोर्ट: ["report"],
  नियम: ["guidelines", "rules"],
  कुकी: ["cookie", "cookies"],
  डेटा: ["data"],
  विश्लेषण: ["analytics"],
};

function terms(input: string): string[] {
  return input
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((term) => term.length > 1 && !STOP_WORDS.has(term));
}

/** Select only relevant, hand-written public product facts for this question. */
export function retrieveSiteKnowledge(question: string, limit = 4): SiteKnowledgeEntry[] {
  const baseTerms = terms(question);
  const queryTerms = [
    ...new Set([...baseTerms, ...baseTerms.flatMap((term) => QUERY_SYNONYMS[term] ?? [])]),
  ];
  if (!queryTerms.length) return [];

  const scored = SITE_KNOWLEDGE.map((entry, index) => {
    const titleTerms = new Set(terms(entry.title));
    const keywordTerms = new Set(entry.keywords.flatMap(terms));
    const contentTerms = new Set(terms(entry.content));
    let score = 0;
    for (const term of queryTerms) {
      if (titleTerms.has(term)) score += 5;
      if (keywordTerms.has(term)) score += 3;
      if (contentTerms.has(term)) score += 1;
    }
    // Match multiword terms when users phrase a question exactly as a page topic.
    if (question.toLocaleLowerCase().includes(entry.title.toLocaleLowerCase())) score += 8;
    return { entry, index, score };
  });

  return scored
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, Math.max(1, Math.min(limit, 6)))
    .map(({ entry }) => entry);
}

export function formatSiteKnowledge(entries: SiteKnowledgeEntry[]): string {
  return entries
    .map(
      (entry) =>
        `### ${entry.title}\n${entry.content}\nSource: https://web.pixelabs.in${entry.path}`,
    )
    .join("\n\n");
}
