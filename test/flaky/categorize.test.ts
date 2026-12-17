import { describe, expect, it } from "vitest";
import { categorize, groupFailures } from "../../src/modules/flaky/categorize.js";

describe("categorize", () => {
  it.each([
    ["TimeoutError: locator.fill: Timeout 10000ms exceeded.", "timeout"],
    ["Test timeout of 30000ms exceeded.", "timeout"],
    ["Error: connect ETIMEDOUT 10.0.0.1:443", "network"],
    ["Error: ENOENT: no such file or directory, stat 'C:\\x.ogg'", "missing-file"],
    ['Error: browserType.launch: Unsupported chromium channel "firefox"', "config"],
    ["Error: expect(received).toBe(expected)", "assertion"],
    ["Something unusual happened", "other"],
    ["HTTP 404 (expected 200): <html>", "http"],
    ["Error: toBeVisible can be only used with Locator object, was called with undefined", "stale-page-object"],
    ["TypeError: loginPage.signIn is not a function", "stale-page-object"],
    ["TypeError: Cannot read properties of null (reading 'x')", "config"],
  ])("%s → %s", (error, expected) => {
    expect(categorize(error)).toBe(expected);
  });

  it("returns other when there is no error", () => {
    expect(categorize(undefined)).toBe("other");
  });
});

describe("groupFailures", () => {
  it("groups timeouts by file", () => {
    const groups = groupFailures([
      { category: "timeout" as const, file: "a.spec.ts", lastError: "locator.click: Timeout 1000ms" },
      { category: "timeout" as const, file: "a.spec.ts", lastError: "locator.fill: Timeout 5000ms" },
      { category: "timeout" as const, file: "b.spec.ts", lastError: "locator.click: Timeout 1000ms" },
    ]);
    expect(groups.map((g) => g.tests.length)).toEqual([2, 1]);
    expect(groups[0].file).toBe("a.spec.ts");
  });

  it("groups other categories by message across files", () => {
    const groups = groupFailures([
      { category: "missing-file" as const, file: "a.spec.ts", lastError: "ENOENT: x.ogg" },
      { category: "missing-file" as const, file: "b.spec.ts", lastError: "ENOENT: x.ogg" },
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].file).toBeUndefined();
  });

  it("keeps different HTTP statuses apart", () => {
    const groups = groupFailures([
      { category: "http" as const, file: "a.spec.ts", lastError: "HTTP 404 (expected 200): <html>" },
      { category: "http" as const, file: "b.spec.ts", lastError: "HTTP 404 (expected 200): Not found" },
      { category: "http" as const, file: "c.spec.ts", lastError: "HTTP 500 (expected 200): boom" },
    ]);
    expect(groups.map((g) => g.tests.length)).toEqual([2, 1]);
  });
});
