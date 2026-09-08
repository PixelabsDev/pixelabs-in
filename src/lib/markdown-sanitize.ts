import { defaultSchema } from "rehype-sanitize";

/**
 * Safe HTML schema for user-authored markdown and HTML.
 *
 * Built on `rehype-sanitize`'s GitHub-flavoured default (no <script>,
 * no event-handler attributes, no javascript:/data: URLs) with a few extra
 * formatting tags and class support for syntax highlighting.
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
    "iframe",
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
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "className", "id", "style"],
    img: [...(defaultSchema.attributes?.img ?? []), "loading", "width", "height"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
    video: ["src", "controls", "poster", "width", "height", "className"],
    source: ["src", "type"],
    iframe: ["src", "allowfullscreen", "className", "width", "height"],
    td: ["colSpan", "rowSpan", "className"],
    th: ["colSpan", "rowSpan", "className"],
    time: ["datetime"],
    abbr: ["title"],
    details: ["open"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto", "tel"],
    src: ["http", "https"],
    poster: ["http", "https"],
  },
};
