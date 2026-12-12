import type { ComponentProps } from "react";
import type ReactMarkdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { markdownSchema } from "@/lib/markdown-sanitize";
import { collapseReferencesSection } from "@/lib/citations";
import { transformVideoEmbeds } from "@/lib/video-embed";

type RemarkPlugins = NonNullable<ComponentProps<typeof ReactMarkdown>["remarkPlugins"]>;
type RehypePlugins = NonNullable<ComponentProps<typeof ReactMarkdown>["rehypePlugins"]>;

export const articleRemarkPlugins: RemarkPlugins = [remarkGfm, remarkMath];

interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function isImgOrLinkedImg(node: HastNode): boolean {
  if (node.type !== "element") return false;
  if (node.tagName === "img") return true;
  if (node.tagName === "a" && Array.isArray(node.children)) {
    const significant = node.children.filter((c) => c.type !== "text" || /\S/.test(c.value ?? ""));
    return significant.length > 0 && significant.every(isImgOrLinkedImg);
  }
  return false;
}

function hasCaptionedImg(nodes: HastNode[]): boolean {
  return nodes.some((n) => {
    if (n.type !== "element") return false;
    if (n.tagName === "img") {
      const alt = n.properties?.alt;
      return typeof alt === "string" && alt.trim().length > 0;
    }
    return Array.isArray(n.children) ? hasCaptionedImg(n.children) : false;
  });
}

function unwrapCaptionedImages(node: HastNode): void {
  if (!Array.isArray(node.children)) return;
  const nextChildren: HastNode[] = [];
  for (const child of node.children) {
    unwrapCaptionedImages(child);
    if (child.type === "element" && child.tagName === "p" && Array.isArray(child.children)) {
      const significant = child.children.filter(
        (c) => c.type !== "text" || /\S/.test(c.value ?? ""),
      );
      if (significant.length > 0 && significant.every(isImgOrLinkedImg)) {
        nextChildren.push(...significant);
        continue;
      }
      // `<figure>` is flow content and cannot legally nest inside `<p>`, which
      // causes browser parsers to split the DOM and break React SSR hydration (#418).
      if (hasCaptionedImg(child.children)) {
        child.tagName = "div";
      }
    }
    nextChildren.push(child);
  }
  node.children = nextChildren;
}

function rehypeUnwrapCaptionedImages() {
  return (tree: HastNode) => {
    unwrapCaptionedImages(tree);
  };
}

/**
 * Sanitize raw HTML BEFORE running rehype-katex so KaTeX's generated MathML,
 * SVG paths, and positioning styles render intact while arbitrary HTML/JS XSS
 * and KaTeX `\href`/`\html*` escape hatches (`trust: false`) remain blocked.
 */
export const articleRehypePlugins: RehypePlugins = [
  [rehypeRaw, { allowDangerousHtml: false }],
  [rehypeSanitize, markdownSchema],
  rehypeUnwrapCaptionedImages,
  [rehypeKatex, { strict: false, throwOnError: false, trust: false }],
];

function isEscaped(text: string, idx: number): boolean {
  let slashes = 0;
  for (let i = idx - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    slashes += 1;
  }
  return slashes % 2 === 1;
}

function findNextSingleDollar(text: string, start: number, paraEnd: number): number {
  for (let i = start; i < paraEnd; i += 1) {
    if (text[i] === "`") {
      let ticks = 1;
      while (i + ticks < paraEnd && text[i + ticks] === "`") ticks += 1;
      const close = text.indexOf("`".repeat(ticks), i + ticks);
      if (close !== -1 && close < paraEnd) {
        i = close + ticks - 1;
        continue;
      }
    }
    if (text[i] === "$" && !isEscaped(text, i)) {
      if (text[i + 1] === "$") {
        i += 1;
        continue;
      }
      return i;
    }
  }
  return -1;
}

function findParagraphEnd(text: string, start: number): number {
  const idx = text.indexOf("\n\n", start);
  return idx === -1 ? text.length : idx;
}

function isCurrencyBoundary(ch: string | undefined): boolean {
  return ch === undefined || /[\s.,;:!?)\]}"'—–/-]/.test(ch);
}

/**
 * Escapes standalone currency `$` amounts (e.g. `$50`, `$50 to $100`,
 * `$50M-$100M`) outside code spans, fenced code blocks, and `$$...$$` math
 * blocks so `remark-math` never misparses prices as inline LaTeX delimiters.
 */
export function escapeCurrencyDollars(source: string): string {
  if (!source || !source.includes("$")) return source;

  let out = "";
  let i = 0;
  const n = source.length;

  while (i < n) {
    // 1. Preserve fenced code blocks (` ``` ` or ` ~~~ `) verbatim.
    if (i === 0 || source[i - 1] === "\n") {
      const fenceMatch = source.slice(i).match(/^[ \t]{0,3}(`{3,}|~{3,})/);
      if (fenceMatch) {
        const fenceChar = fenceMatch[1][0];
        const fenceLen = fenceMatch[1].length;
        const lineEnd = source.indexOf("\n", i);
        if (lineEnd === -1) {
          out += source.slice(i);
          break;
        }
        const closeRe = new RegExp(`^[ \\t]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`, "m");
        const afterOpen = lineEnd + 1;
        const closeMatch = closeRe.exec(source.slice(afterOpen));
        const blockEnd = closeMatch ? afterOpen + closeMatch.index + closeMatch[0].length : n;
        out += source.slice(i, blockEnd);
        i = blockEnd;
        continue;
      }
    }

    // 2. Preserve inline code spans verbatim.
    if (source[i] === "`" && !isEscaped(source, i)) {
      let ticks = 1;
      while (i + ticks < n && source[i + ticks] === "`") ticks += 1;
      const closeIdx = source.indexOf("`".repeat(ticks), i + ticks);
      if (closeIdx !== -1) {
        const spanEnd = closeIdx + ticks;
        out += source.slice(i, spanEnd);
        i = spanEnd;
        continue;
      }
    }

    // 3. Preserve `$$...$$` display math spans verbatim.
    if (source[i] === "$" && source[i + 1] === "$" && !isEscaped(source, i)) {
      let j = i + 2;
      let closed = -1;
      while (j < n - 1) {
        if (source[j] === "$" && source[j + 1] === "$" && !isEscaped(source, j)) {
          closed = j + 2;
          break;
        }
        j += 1;
      }
      if (closed !== -1) {
        out += source.slice(i, closed);
        i = closed;
        continue;
      }
      out += "$$";
      i += 2;
      continue;
    }

    // 4. Inspect unescaped single `$` in prose.
    if (source[i] === "$" && !isEscaped(source, i)) {
      const next = source[i + 1];
      if (!next || /\s/.test(next)) {
        out += "$";
        i += 1;
        continue;
      }

      const currMatch = source
        .slice(i)
        .match(/^\$\d[\d,]*(?:\.\d+)?(?:[kKmMbBtT](?=[\s.,;:!?)\]}"'—–/-]|$))?/);
      if (currMatch && isCurrencyBoundary(source[i + currMatch[0].length])) {
        const tokEnd = i + currMatch[0].length;
        const paraEnd = findParagraphEnd(source, tokEnd);
        const nextDollar = findNextSingleDollar(source, tokEnd, paraEnd);

        let treatAsCurrency = false;
        if (nextDollar === -1) {
          treatAsCurrency = true;
        } else {
          const between = source.slice(tokEnd, nextDollar);
          const charBeforeNext = source[nextDollar - 1];
          const charAfterNext = source[nextDollar + 1];
          const hasMathSyntax = /[\\^_{}=<>]/.test(between);
          const looksLikeProse = /[A-Za-z]{2,}/.test(
            between.replace(/\\[A-Za-z]+(?:\{[^}]*\})?/g, ""),
          );
          const nextIsDigit = Boolean(charAfterNext && /\d/.test(charAfterNext));
          const spaceBeforeNext = Boolean(charBeforeNext && /\s/.test(charBeforeNext));
          if (nextIsDigit || spaceBeforeNext || (looksLikeProse && !hasMathSyntax)) {
            treatAsCurrency = true;
          }
        }

        if (treatAsCurrency) {
          out += "\\$";
          i += 1;
          continue;
        }
      }

      // Copy legitimate inline math span `$...$` untouched (so internals aren't altered).
      const paraEnd = findParagraphEnd(source, i + 1);
      let searchFrom = i + 1;
      let closeMath = -1;
      while (searchFrom < paraEnd) {
        const cand = findNextSingleDollar(source, searchFrom, paraEnd);
        if (cand === -1) break;
        const prevCh = source[cand - 1];
        const afterCh = source[cand + 1];
        if (prevCh && !/\s/.test(prevCh) && (!afterCh || !/\d/.test(afterCh))) {
          closeMath = cand;
          break;
        }
        searchFrom = cand + 1;
      }

      if (closeMath !== -1) {
        out += source.slice(i, closeMath + 1);
        i = closeMath + 1;
        continue;
      }

      out += "$";
      i += 1;
      continue;
    }

    out += source[i];
    i += 1;
  }

  return out;
}

/**
 * Full article Markdown preparation shared by the article page and editors:
 * transforms video embeds, collapses author-written References sections, and
 * protects currency dollar signs before remark-math parses equations.
 */
export function prepareArticleMarkdown(content: string): string {
  return escapeCurrencyDollars(collapseReferencesSection(transformVideoEmbeds(content)));
}
