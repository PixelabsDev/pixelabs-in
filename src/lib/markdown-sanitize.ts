import { defaultSchema } from "rehype-sanitize";

/**
 * Safe HTML schema for user-authored markdown.
 *
 * Built on `rehype-sanitize`'s GitHub-flavoured default (no <script>, no
 * event-handler attributes, no javascript:/data: URLs) with a few extra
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
  ],
  attributes: {
    ...defaultSchema.attributes,
    "*": [...(defaultSchema.attributes?.["*"] ?? []), "className", "id"],
    img: [...(defaultSchema.attributes?.img ?? []), "loading", "width", "height"],
    a: [...(defaultSchema.attributes?.a ?? []), "target", "rel"],
    video: ["src", "controls", "poster", "width", "height", "className"],
    source: ["src", "type"],
  },
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto", "tel"],
    src: ["http", "https"],
    poster: ["http", "https"],
  },
};
