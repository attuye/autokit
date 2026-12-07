import { describe, expect, it } from "vitest";
import { similarity } from "../../src/modules/heal/similarity.js";

describe("similarity", () => {
  it("is 1 for the same text, ignoring case and punctuation", () => {
    expect(similarity("Sign in", "sign-in")).toBe(1);
  });

  it("is 0.8 when one text contains the other", () => {
    expect(similarity("Sign in", "Sign in now")).toBe(0.8);
  });

  it("is 0 when either side is empty", () => {
    expect(similarity("", "Login")).toBe(0);
    expect(similarity("Login", "   ")).toBe(0);
  });

  it("scores small typos high", () => {
    expect(similarity("Sumbit", "Submit")).toBeGreaterThan(0.6);
  });

  it("scores unrelated words low", () => {
    expect(similarity("Submit", "Login")).toBeLessThan(0.4);
  });

  it("compares non-Latin scripts instead of stripping them", () => {
    expect(similarity("ግባ", "ግባ")).toBe(1);
    expect(similarity("ግባ", "ውጣ")).toBeLessThan(1);
  });
});