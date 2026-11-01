import { describe, expect, test } from "bun:test";
import { acceptsMarkdown } from "../html-to-markdown";

describe("acceptsMarkdown", () => {
  test("accepts the exact type", () => {
    expect(acceptsMarkdown("text/markdown")).toBe(true);
  });

  test("is case insensitive", () => {
    expect(acceptsMarkdown("TEXT/MARKDOWN")).toBe(true);
    expect(acceptsMarkdown("Text/Markdown")).toBe(true);
  });

  test("finds it inside a browser-style list", () => {
    expect(acceptsMarkdown("text/markdown, text/plain;q=0.9, */*;q=0.1")).toBe(true);
    expect(acceptsMarkdown("application/json, text/markdown;q=0.8")).toBe(true);
  });

  test("honours quality values", () => {
    expect(acceptsMarkdown("text/markdown;q=0.5")).toBe(true);
    expect(acceptsMarkdown("text/markdown; q=0.001")).toBe(true);
  });

  test("treats q=0 as an explicit refusal", () => {
    expect(acceptsMarkdown("text/markdown;q=0")).toBe(false);
    expect(acceptsMarkdown("text/markdown;Q=0")).toBe(false);
    expect(acceptsMarkdown("text/markdown;q=0.000")).toBe(false);
  });

  test("ignores unrelated media types that merely contain the string", () => {
    expect(acceptsMarkdown("text/markdownish")).toBe(false);
    expect(acceptsMarkdown("application/text/markdown")).toBe(false);
  });

  test("returns false for JSON-only or empty headers", () => {
    expect(acceptsMarkdown("application/json")).toBe(false);
    expect(acceptsMarkdown("text/html")).toBe(false);
    expect(acceptsMarkdown("")).toBe(false);
    expect(acceptsMarkdown(null)).toBe(false);
    expect(acceptsMarkdown(undefined)).toBe(false);
  });

  test("ignores other parameters without losing the match", () => {
    expect(acceptsMarkdown("text/markdown; charset=utf-8")).toBe(true);
    expect(acceptsMarkdown("text/markdown;charset=utf-8;q=0.9")).toBe(true);
  });
});
