import { describe, expect, it } from "vitest";
import { locatorFailure, httpStatusOf } from "../../src/modules/flaky/reporter.js";

describe("locatorFailure", () => {
  it("detects a toBeVisible failure on a missing element", () => {
    const msg = [
      "Error: expect(locator).toBeVisible() failed",
      "",
      "Locator: getByRole('button', { name: 'Sign in' })",
      "Expected: visible",
      "Timeout: 5000ms",
      "Error: element(s) not found",
    ].join("\n");
    expect(locatorFailure(msg)).toEqual({ locator: "getByRole('button', { name: 'Sign in' })", issue: "not-found" });
  });

  it("detects an action stuck when the whole test timed out (two errors)", () => {
    const msg = [
      "Test timeout of 30000ms exceeded.",
      "Error: locator.click: Test timeout of 30000ms exceeded.",
      "Call log:",
      "  - waiting for getByRole('button', { name: 'Sign in' })",
    ].join("\n");
    expect(locatorFailure(msg)).toEqual({ locator: "getByRole('button', { name: 'Sign in' })", issue: "not-found" });
  });

  it("detects an action timeout", () => {
    const msg =
      "TimeoutError: locator.fill: Timeout 10000ms exceeded.\nCall log:\n  - waiting for locator('#username')";
    expect(locatorFailure(msg)?.issue).toBe("not-found");
  });

  it("detects an ambiguous locator", () => {
    const msg = [
      "Error: locator.click: Error: strict mode violation: getByRole('button') resolved to 2 elements:",
      "Call log:",
      "  - waiting for getByRole('button')",
    ].join("\n");
    expect(locatorFailure(msg)).toEqual({ locator: "getByRole('button')", issue: "ambiguous" });
  });

  it("ignores assertion failures on elements that were found", () => {
    const msg = [
      "Error: expect(locator).toHaveText(expected) failed",
      "",
      "Locator: getByRole('heading')",
      'Expected string: "Welcome"',
      'Received string: "Hello"',
      "Timeout: 5000ms",
    ].join("\n");
    expect(locatorFailure(msg)).toBeUndefined();
  });

  it("ignores errors without a locator", () => {
    expect(locatorFailure("Error: ENOENT: no such file or directory")).toBeUndefined();
  });
});

describe("httpStatusOf", () => {
  it("reads expected and received HTTP statuses", () => {
    const msg = "Error: Pet not found\n\nexpect(received).toBe(expected)\n\nExpected: 200\nReceived: 404";
    expect(httpStatusOf(msg)).toEqual({ expected: 200, received: 404 });
  });

  it("ignores numbers that aren't HTTP statuses", () => {
    expect(httpStatusOf("Expected: 3\nReceived: 5")).toBeUndefined();
  });
});
