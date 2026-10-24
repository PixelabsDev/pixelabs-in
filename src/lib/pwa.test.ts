import { expect, test, describe } from "bun:test";
import { isPreviewHost } from "./pwa";

describe("isPreviewHost", () => {
  test("returns true for exact matches of lovableproject domains", () => {
    expect(isPreviewHost("lovableproject.com")).toBe(true);
    expect(isPreviewHost("lovableproject-dev.com")).toBe(true);
    expect(isPreviewHost("beta.lovable.dev")).toBe(true);
  });

  test("returns true for subdomains of lovableproject domains", () => {
    expect(isPreviewHost("foo.lovableproject.com")).toBe(true);
    expect(isPreviewHost("bar.lovableproject-dev.com")).toBe(true);
    expect(isPreviewHost("baz.beta.lovable.dev")).toBe(true);
  });

  test("returns true for preview prefixes", () => {
    expect(isPreviewHost("preview--foo.lovable.dev")).toBe(true);
    expect(isPreviewHost("preview--bar")).toBe(true);
    expect(isPreviewHost("id-preview--foo.lovable.dev")).toBe(true);
    expect(isPreviewHost("id-preview--baz")).toBe(true);
  });

  test("returns false for unrelated domains", () => {
    expect(isPreviewHost("example.com")).toBe(false);
    expect(isPreviewHost("pixelabs.in")).toBe(false);
    expect(isPreviewHost("web.pixelabs.in")).toBe(false);
    expect(isPreviewHost("localhost")).toBe(false);
    expect(isPreviewHost("127.0.0.1")).toBe(false);
  });

  test("returns false for partial matches not starting/ending properly", () => {
    expect(isPreviewHost("mylovableproject.com")).toBe(false);
    expect(isPreviewHost("mylovableproject-dev.com")).toBe(false);
    expect(isPreviewHost("mybeta.lovable.dev")).toBe(false);
    expect(isPreviewHost("lovableproject.com.org")).toBe(false);
    expect(isPreviewHost("lovableproject-dev.com.org")).toBe(false);
    expect(isPreviewHost("beta.lovable.dev.org")).toBe(false);
  });

  test("returns false for domain matches that are just prefixes of the suffix match", () => {
    expect(isPreviewHost("not-preview--lovable.dev")).toBe(false);
  });

  test("handles empty and edge cases gracefully", () => {
    expect(isPreviewHost("")).toBe(false);
  });
});
