import { describe, expect, test } from "bun:test";
import {
  filterUniqueRelatedPosts,
  isEdgePostFresh,
  normalizeComparisonText,
  stripLeadingTitleAndIntro,
} from "../content-cleanup";

describe("content-cleanup", () => {
  test("strips duplicate leading markdown H1 matching post title", () => {
    const title = "The Architecture of Autonomous AI Agents: Execution Sandboxes, Tool Use";
    const content = `# ${title}\n\nLarge language models are quietly crossing a threshold.\n\n## Sandboxes`;
    const cleaned = stripLeadingTitleAndIntro(content, title);

    expect(cleaned.startsWith("Large language models")).toBe(true);
    expect(cleaned).toContain("## Sandboxes");
    expect(cleaned).not.toContain(`# ${title}`);
  });

  test("strips duplicate leading HTML h1 matching post title and keeps distinct lead paragraph", () => {
    const title = "The Cancel Button Is a Design Decision";
    const excerpt =
      "Signing up takes eleven seconds. Cancelling takes a phone call — and that gap is designed, measured, and now regulated.";
    const content = `<h1>The Cancel Button Is a Design Decision</h1>\n\n<p>Signing up for a streaming service takes about eleven seconds.</p>`;

    const cleaned = stripLeadingTitleAndIntro(content, title, excerpt);
    expect(cleaned).toBe("<p>Signing up for a streaming service takes about eleven seconds.</p>");
  });

  test("strips duplicate subtitle/excerpt immediately following leading H1", () => {
    const title = "Edge Caching at Scale";
    const excerpt = "How Cloudflare Workers and D1 serve static articles with sub-20ms TTFB.";
    const content = `# Edge Caching at Scale\n\nHow Cloudflare Workers and D1 serve static articles with sub-20ms TTFB.\n\n## Architecture\n\nDetails follow.`;

    const cleaned = stripLeadingTitleAndIntro(content, title, excerpt);
    expect(cleaned.startsWith("## Architecture")).toBe(true);
    expect(cleaned).toContain("Details follow.");
  });

  test("preserves leading h2 headings and unrelated opening headings", () => {
    const title = "The Anatomy of Modern Financial Cyber Fraud";
    const content = `<h2>1. The Paradigm Shift in Online Financial Crime</h2>\n\n<p>The global payments ecosystem has completed a shift.</p>`;

    const cleaned = stripLeadingTitleAndIntro(content, title);
    expect(cleaned).toBe(content);
  });

  test("preserves mid-article H1 if opening body does not match title", () => {
    const title = "Completely Different Title";
    const content = `Opening context paragraph.\n\n# Appendix Notes\n\nExtra details.`;

    const cleaned = stripLeadingTitleAndIntro(content, title);
    expect(cleaned).toBe(content);
  });

  test("normalizeComparisonText strips punctuation, markdown links, and tags", () => {
    expect(
      normalizeComparisonText("<strong>The Cancel-Button:</strong> [Design](https://a.test)"),
    ).toBe("the cancel button design");
  });

  test("filterUniqueRelatedPosts excludes current post by id, slug, or title and deduplicates", () => {
    const items = [
      { id: "1", slug: "cancel-btn", title: "The Cancel Button Is a Design Decision" },
      { id: "2", slug: "cancel-btn", title: "Mirror copy" },
      { id: "3", slug: "cancel-btn-2", title: "The Cancel Button Is a Design Decision!" },
      { id: "4", slug: "agents", title: "Autonomous Agents" },
      { id: "5", slug: "agents-dupe", title: "Autonomous Agents" },
      { id: "6", slug: "fraud", title: "Financial Cyber Fraud" },
      { id: "7", slug: "deepfakes", title: "Synthetic Identity" },
    ];
    const filtered = filterUniqueRelatedPosts(items, {
      id: "1",
      slug: "cancel-btn",
      title: "The Cancel Button Is a Design Decision",
    });

    expect(filtered.map((p) => p.slug)).toEqual(["agents", "fraud", "deepfakes"]);
  });

  test("isEdgePostFresh allows equal or newer edge rows and rejects stale cache", () => {
    expect(isEdgePostFresh("2026-12-12T10:00:00Z", "2026-12-12T10:00:00Z")).toBe(true);
    expect(isEdgePostFresh("2026-12-12T10:00:00Z", "2026-12-12T10:00:00.500Z")).toBe(true);
    expect(isEdgePostFresh("2026-12-12T10:00:00Z", "2026-12-12T10:05:00Z")).toBe(false);
    expect(isEdgePostFresh(null, "2026-12-12T10:05:00Z")).toBe(false);
    expect(isEdgePostFresh("2026-12-12T10:00:00Z", null)).toBe(true);
  });
});
