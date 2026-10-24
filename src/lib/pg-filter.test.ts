import { describe, it, expect } from "bun:test";
import { pgFilterValue, pgLikePattern } from "./pg-filter";

describe("pg-filter", () => {
  describe("pgFilterValue", () => {
    it("wraps string in double quotes", () => {
      expect(pgFilterValue("simple")).toBe('"simple"');
    });

    it("escapes backslashes", () => {
      expect(pgFilterValue("path\\to\\file")).toBe('"path\\\\to\\\\file"');
    });

    it("escapes double quotes", () => {
      expect(pgFilterValue('he said "hello"')).toBe('"he said \\"hello\\""');
    });

    it("escapes both backslashes and double quotes", () => {
      expect(pgFilterValue('foo\\"bar"')).toBe('"foo\\\\\\"bar\\""');
    });

    it("handles empty strings", () => {
      expect(pgFilterValue("")).toBe('""');
    });

    it("handles strings with structural characters safely", () => {
      // Testing the exact use-case mentioned in comments: commas and parentheses
      expect(pgFilterValue("id.eq.1,id.eq.2")).toBe('"id.eq.1,id.eq.2"');
      expect(pgFilterValue("(id.eq.1)")).toBe('"(id.eq.1)"');
    });
  });

  describe("pgLikePattern", () => {
    it("wraps term in % and double quotes", () => {
      expect(pgLikePattern("search")).toBe('"%search%"');
    });

    it("escapes backslashes in search term", () => {
      expect(pgLikePattern("test\\term")).toBe('"%test\\\\term%"');
    });

    it("escapes double quotes in search term", () => {
      expect(pgLikePattern('test"term')).toBe('"%test\\"term%"');
    });

    it("handles empty strings", () => {
      expect(pgLikePattern("")).toBe('"%%"');
    });
  });
});
