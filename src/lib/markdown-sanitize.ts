import { defaultSchema } from "rehype-sanitize";

/**
 * Safe HTML schema for user-authored markdown and HTML.
 *
 * Built on `rehype-sanitize`'s GitHub-flavoured default (no <script>,
 * no event-handler attributes, no javascript:/data: URLs) with a few extra
 * formatting tags and class support for syntax highlighting.
 *
 * Security notes (code review H6): the `style` attribute is NOT allowed
 * anywhere (CSS injection enabled clickjacking overlays and data
 * exfiltration via background-image URLs), and `iframe` is not a
 * permitted tag at all — a same-origin or attacker-origin iframe can
 * host scripts or phishing UI. If media embedding is ever needed, add a
 * dedicated server-side embed renderer (like link previews) instead of
 * allowing raw iframes.
 */
export const markdownSchema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames ?? []),
    "figure",
    "figcaption",
    "mark",
    "u",
    "small",
    "video",
    "source",
    // HTML-editor additions
    "h1",
    "table",
    "thead",
    "tbody",
    "tfoot",
    "tr",
    "td",
    "th",
    "details",
    "summary",
    "span",
    "abbr",
    "kbd",
    "sub",
    "sup",
    "cite",
    "var",
    "s",
    "del",
    "ins",
    "time",
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "className", "id"],
    img: [...(defaultSchema.attributes?.img ?? []), "loading", "width", "height", "className"],
    // className matters here: article content marks up video embeds, callouts
    // and citations with classes, and a tag with its own attribute list does
    // not inherit the "*" list.
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel", "className"],
    video: ["src", "controls", "poster", "width", "height", "className"],
    source: ["src", "type", "className"],
    td: ["colSpan", "rowSpan", "className"],
    th: ["colSpan", "rowSpan", "className"],
    time: ["datetime", "className"],
    abbr: ["title", "className"],
    details: ["open", "className"],
    summary: ["className"],
    div: ["className"],
    p: ["className"],
    span: ["className"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto", "tel"],
    src: ["http", "https"],
    poster: ["http", "https"],
  },
};
