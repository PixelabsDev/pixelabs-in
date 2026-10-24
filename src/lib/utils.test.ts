import { describe, expect, it } from "bun:test";
import { errorMessage } from "./utils";

describe("errorMessage", () => {
  it("should return error.message when passed an Error object", () => {
    const error = new Error("Something went wrong");
    expect(errorMessage(error, "Fallback message")).toBe("Something went wrong");
  });

  it("should return the fallback message when passed a string", () => {
    expect(errorMessage("Just a string error", "Fallback message")).toBe("Fallback message");
  });

  it("should return the fallback message when passed a plain object", () => {
    expect(errorMessage({ message: "An object" }, "Fallback message")).toBe("Fallback message");
  });

  it("should return the fallback message when passed null", () => {
    expect(errorMessage(null, "Fallback message")).toBe("Fallback message");
  });

  it("should return the fallback message when passed undefined", () => {
    expect(errorMessage(undefined, "Fallback message")).toBe("Fallback message");
  });
});
