import { describe, expect, it } from "vitest";
import { plural } from "../../src/core/text.js";

describe("plural", () => {
  it("uses the singular for exactly one", () => {
    expect(plural(1, "element")).toBe("element");
  });

  it("adds an s for zero and many", () => {
    expect(plural(0, "element")).toBe("elements");
    expect(plural(12, "element")).toBe("elements");
  });

  it("accepts an irregular plural", () => {
    expect(plural(2, "entry", "entries")).toBe("entries");
  });
});
