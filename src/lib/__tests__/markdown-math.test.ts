import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import { CaptionedImage } from "../../components/CaptionedImage";
import {
  articleRehypePlugins,
  articleRemarkPlugins,
  escapeCurrencyDollars,
  prepareArticleMarkdown,
} from "../markdown-math";

function renderArticleMarkdown(markdown: string): string {
  return renderToStaticMarkup(
    createElement(ReactMarkdown, {
      remarkPlugins: articleRemarkPlugins,
      rehypePlugins: articleRehypePlugins,
      components: {
        img: (props) => createElement(CaptionedImage, props),
      },
      children: prepareArticleMarkdown(markdown),
    }),
  );
}

describe("markdown-math", () => {
  test("renders inline and block LaTeX math cleanly with KaTeX", () => {
    const html = renderArticleMarkdown(
      "Inline rate $\\dot{b} = 0.16\\,\\mathrm{yr}^{-1}$, unit $0.16 \\text{ yr}^{-1}$, and variables $P_{\\text{orb}}$, $M_{\\text{Jup}}$, $i_{\\text{sky}}(t)$, $i_{\\text{mut}} > 5^\\circ$, $\\Omega_{\\text{inv}}$, $b_0 < 0$.\n\n$$\n\\cos i_{\\mathrm{sky}}(t) = \\cos I \\cos i_{\\mathrm{inv}}\n$$",
    );

    expect(html).toContain('class="katex"');
    expect(html).toContain('class="katex-display"');
    expect(html).toContain("http://www.w3.org/1998/Math/MathML");
    expect(html).not.toContain("$P_");
    expect(html).not.toContain("$0.16");
  });

  test("preserves currency dollar values and ranges without misparsing as math", () => {
    const samples = [
      "It costs $50 today.",
      "Prices rose from $50 to $100 this year.",
      "Funding reached $50M-$100M in Q4.",
      "Compare $1,200.50 and $500 across tiers.",
    ];

    for (const s of samples) {
      const html = renderArticleMarkdown(s);
      expect(html).not.toContain('class="katex"');
      expect(html).toContain("$50");
    }
  });

  test("handles mixed currency and genuine inline math in the same paragraph", () => {
    const md = "Plan costs $50 per seat when $\\alpha = 0.16$ and budget is under $100.";
    const html = renderArticleMarkdown(md);

    expect(html).toContain("$50");
    expect(html).toContain("$100");
    expect(html).toContain('class="katex"');
  });

  test("keeps arithmetic inline math like $100 - 20 = 80$ as math while leaving code untouched", () => {
    const escaped = escapeCurrencyDollars(
      "Equation $100 - 20 = 80$ and code `$50 to $100`.\n\n```js\nconst p = '$50 and $100';\n```",
    );
    expect(escaped).toContain("$100 - 20 = 80$");
    expect(escaped).toContain("`$50 to $100`");
    expect(escaped).toContain("const p = '$50 and $100';");
  });

  test("sanitizes raw HTML XSS and blocks KaTeX javascript href escape hatches", () => {
    const html = renderArticleMarkdown(
      '<script>alert(1)</script><img src="https://example.com/a.png" onerror="alert(1)" /> <code class="language-math math-inline">\\href{javascript:alert(1)}{click}</code>',
    );

    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain("#cc0000");
  });

  test("unwraps captioned figures from paragraph tags to prevent React hydration mismatch", () => {
    const standalone = renderArticleMarkdown(
      "![Exoplanet transit geometry](https://example.com/transit.png)",
    );
    expect(standalone).toContain("<figure>");
    expect(standalone).not.toContain("<p><figure>");
    expect(standalone).not.toContain("<p>");

    const mixed = renderArticleMarkdown(
      "Inline text before ![Exoplanet transit geometry](https://example.com/transit.png).",
    );
    expect(mixed).toContain("<div>");
    expect(mixed).toContain("<figure>");
    expect(mixed).not.toContain("<p>");
  });
});
