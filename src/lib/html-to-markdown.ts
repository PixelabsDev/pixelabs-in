// HTML -> Markdown conversion for agent content negotiation
// (Accept: text/markdown). Kept dependency-free: a focused regex converter
// covering the elements this site actually renders, modelled on Cloudflare's
// "Markdown for Agents" output format: YAML frontmatter from meta tags,
// body markdown, non-content chrome stripped.

const CONTENT_SIGNAL = "search=yes, ai-train=no, ai-input=yes";

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/gi, "/")
    .replace(/&hellip;/g, "\u2026")
    .replace(/&mdash;/g, "\u2014")
    .replace(/&ndash;/g, "\u2013")
    .replace(/&rsquo;/g, "\u2019")
    .replace(/&lsquo;/g, "\u2018")
    .replace(/&ldquo;/g, "\u201c")
    .replace(/&rdquo;/g, "\u201d")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function attrValue(tag: string, name: string): string {
  const m =
    tag.match(new RegExp(name + '\\s*=\\s*"([^"]*)"', "i")) ??
    tag.match(new RegExp(name + "\\s*=\\s*'([^']*)'", "i"));
  return m ? decodeEntities(m[1]).trim() : "";
}

function stripTags(s: string): string {
  return s.replace(/<[^>]+>/g, " ");
}

function inlineMarkdown(s: string): string {
  s = s.replace(
    /<a\s[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a\s*>/gi,
    (_m, href: string, txt: string) => {
      const t = stripTags(txt).replace(/\s+/g, " ").trim();
      if (!href || !t) return t || href;
      return `[${t}](${href})`;
    },
  );
  s = s.replace(/<img\s[^>]*\/?>/gi, (m: string) => {
    const alt = attrValue(m, "alt");
    const src = attrValue(m, "src");
    return src ? `![${alt || "image"}](${src})` : "";
  });
  s = s.replace(
    /<(strong|b)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi,
    (_m, _t, txt: string) => `**${txt.replace(/\s+/g, " ").trim()}**`,
  );
  s = s.replace(
    /<(em|i)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi,
    (_m, _t, txt: string) => `*${txt.replace(/\s+/g, " ").trim()}*`,
  );
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = decodeEntities(stripTags(s));
  return s.replace(/[ \t]+/g, " ").trim();
}

export function htmlToMarkdown(html: string): string {
  let s = html;

  // --- frontmatter metadata (before <head> is stripped) ---
  const title =
    (s.match(/<title[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "").trim() ||
    attrValue(s.match(/<meta[^>]+property=["']og:title["'][^>]*>/i)?.[0] ?? "", "content");
  const description =
    attrValue(s.match(/<meta[^>]+name=["']description["'][^>]*>/i)?.[0] ?? "", "content") ||
    attrValue(s.match(/<meta[^>]+property=["']og:description["'][^>]*>/i)?.[0] ?? "", "content");
  const image = attrValue(
    s.match(/<meta[^>]+property=["']og:image["'][^>]*>/i)?.[0] ?? "",
    "content",
  );

  // --- strip non-content chrome ---
  // A single pass is not enough: nested or malformed markup can survive it (the
  // classic `<scr<script>ipt>` shape), which is what CodeQL reports as incomplete
  // multi-character sanitization. Apply each rule until the string stops changing.
  const stripUntilStable = (input: string, apply: (value: string) => string): string => {
    let current = input;
    for (let i = 0; i < 5; i += 1) {
      const next = apply(current);
      if (next === current) return current;
      current = next;
    }
    return current;
  };

  s = stripUntilStable(s, (v) => v.replace(/<!--[\s\S]*?-->/g, ""));
  s = stripUntilStable(s, (v) =>
    v.replace(
      /<(script|style|noscript|svg|iframe|template|head|form|button|select|dialog)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
      "",
    ),
  );
  s = stripUntilStable(s, (v) =>
    v.replace(/<(nav|header|footer|aside)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "\n"),
  );

  // --- code blocks first (protect their content from other rules) ---
  s = s.replace(
    /<pre\b[^>]*>\s*<code\b[^>]*>([\s\S]*?)<\/code\s*>\s*<\/pre\s*>/gi,
    (_m, code: string) =>
      "\n\n```\n" + decodeEntities(stripTags(code)).replace(/\s+$/, "") + "\n```\n\n",
  );
  s = s.replace(
    /<pre\b[^>]*>([\s\S]*?)<\/pre\s*>/gi,
    (_m, code: string) =>
      "\n\n```\n" + decodeEntities(stripTags(code)).replace(/\s+$/, "") + "\n```\n\n",
  );
  s = s.replace(
    /<code\b[^>]*>([\s\S]*?)<\/code\s*>/gi,
    (_m, txt: string) => "`" + inlineMarkdown(txt) + "`",
  );

  // --- blockquotes ---
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote\s*>/gi, (_m, txt: string) => {
    const body = inlineMarkdown(txt)
      .split("\n")
      .map((l) => "> " + l)
      .join("\n");
    return "\n\n" + body + "\n\n";
  });

  // --- tables -> GFM pipe tables ---
  s = s.replace(/<table\b[^>]*>([\s\S]*?)<\/table\s*>/gi, (_m, tbl: string) => {
    const rows = Array.from(tbl.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi));
    if (!rows.length) return "";
    const out = rows.map(
      (r) =>
        "| " +
        Array.from(r[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]\s*>/gi))
          .map((c) =>
            inlineMarkdown(c[1])
              // Escape the escape character first, otherwise a literal `\|` becomes `\\|`.
              .replace(/\\/g, "\\\\")
              .replace(/\|/g, "\\|")
              .replace(/\n/g, " "),
          )
          .join(" | ") +
        " |",
    );
    const cols = out[0].split("|").length - 2;
    const sep = "|" + " --- |".repeat(cols);
    return "\n\n" + out[0] + "\n" + sep + "\n" + out.slice(1).join("\n") + "\n\n";
  });

  // --- lists ---
  s = s.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol\s*>/gi, (_m, items: string) => {
    let n = 0;
    return (
      "\n" +
      items.replace(
        /<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi,
        (_li, it: string) => "\n" + ++n + ". " + inlineMarkdown(it),
      ) +
      "\n"
    );
  });
  s = s.replace(
    /<ul\b[^>]*>([\s\S]*?)<\/ul\s*>/gi,
    (_m, items: string) =>
      "\n" +
      items.replace(
        /<li\b[^>]*>([\s\S]*?)<\/li\s*>/gi,
        (_li, it: string) => "\n- " + inlineMarkdown(it),
      ) +
      "\n",
  );

  // --- headings, paragraphs, rules ---
  s = s.replace(
    /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi,
    (_m, lvl: string, txt: string) =>
      "\n\n" + "#".repeat(Number(lvl)) + " " + inlineMarkdown(txt) + "\n",
  );
  s = s.replace(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi, (_m, txt: string) => {
    const t = inlineMarkdown(txt);
    return t ? "\n\n" + t + "\n" : "\n";
  });
  s = s.replace(/<hr\s*\/?>/gi, "\n\n---\n\n");

  // --- everything else: strip tags, keep text ---
  s = decodeEntities(stripTags(s));

  // --- whitespace cleanup ---
  s = s.replace(/[ \t]+/g, " ");
  s = s.replace(/ ?\n ?/g, "\n");
  s = s.replace(/\n{3,}/g, "\n\n");
  s = s.trim();

  const fm: string[] = ["---"];
  if (title) fm.push("title: " + title.replace(/\s+/g, " "));
  if (description) fm.push("description: " + description.replace(/\s+/g, " "));
  if (image) fm.push("image: " + image.replace(/\s+/g, " "));
  fm.push("---");

  return fm.join("\n") + "\n\n" + s + "\n";
}

/**
 * Parse an Accept header for text/markdown, honouring media-type parameters.
 *
 * The previous check was `.toLowerCase().includes("text/markdown")`, which got
 * three things wrong: it matched `text/markdown;q=0` (an explicit refusal), it
 * matched a substring inside unrelated types, and it ignored the case of the
 * q parameter itself. This parses properly and treats q=0 as "do not use".
 */
export function acceptsMarkdown(header: string | null | undefined): boolean {
  if (!header) return false;
  for (const part of header.split(",")) {
    const [typeRaw, ...params] = part.split(";");
    const type = typeRaw.trim().toLowerCase();
    if (type !== "text/markdown") continue;

    let q = 1;
    for (const param of params) {
      const [k, v] = param.split("=").map((x) => x.trim());
      if (k.toLowerCase() === "q") {
        const parsed = Number.parseFloat(v);
        q = Number.isFinite(parsed) ? parsed : 1;
      }
    }
    return q > 0;
  }
  return false;
}

export function wantsMarkdown(request: Request): boolean {
  if (request.method !== "GET") return false;
  return acceptsMarkdown(request.headers.get("accept"));
}

// Convert a rendered-HTML response into a text/markdown response.
// Returns null when the response is not HTML (nothing to convert).
export async function toMarkdownResponse(response: Response): Promise<Response | null> {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) return null;
  const html = await response.text();
  const markdown = htmlToMarkdown(html);
  return new Response(markdown, {
    status: response.status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      "Cache-Control": "public, max-age=600",
      "x-markdown-tokens": String(Math.ceil(markdown.length / 4)),
      "x-original-tokens": String(Math.ceil(html.length / 4)),
      "Content-Signal": CONTENT_SIGNAL,
    },
  });
}
