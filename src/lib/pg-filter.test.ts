import { describe, it, expect } from "vitest";
import { pgFilterValue, pgLikePattern } from "./pg-filter";

describe("pg-filter", () => {
  describe("pgFilterValue", () => {
    it("wraps a simple string in quotes", () => {
      expect(pgFilterValue("hello")).toBe('"hello"');
    });

    it("escapes quotes", () => {
      expect(pgFilterValue('hello"world')).toBe('"hello\\"world"');
    });

    it("escapes backslashes", () => {
      expect(pgFilterValue("hello\\world")).toBe('"hello\\\\world"');
    });

    it("escapes both quotes and backslashes", () => {
      expect(pgFilterValue('hello\\"world')).toBe('"hello\\\\\\"world"');
    });

    it("handles empty strings", () => {
      expect(pgFilterValue("")).toBe('""');
    });

    it("does not double escape already escaped strings", () => {
      // it should escape whatever is passed, treating it as a literal string
      expect(pgFilterValue('hello\\"world')).toBe('"hello\\\\\\"world"');
    });
  });

  describe("pgLikePattern", () => {
    it("wraps a term in % and quotes", () => {
      expect(pgLikePattern("hello")).toBe('"%hello%"');
    });

    it("escapes quotes and backslashes in the term", () => {
      expect(pgLikePattern('hello"world\\')).toBe('"%hello\\"world\\\\%"');
    });
  });
});
