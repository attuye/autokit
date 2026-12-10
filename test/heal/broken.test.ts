import { describe, expect, it } from "vitest";
import { findBrokenLocators, normalizeLocator } from "../../src/modules/heal/broken.js";
import type { RunRecord, TestRecord } from "../../src/modules/flaky/reporter.js";
import type { FingerprintFile } from "../../src/modules/ui/fingerprints.js";

const rec = (over: Partial<TestRecord>): TestRecord => ({
  key: over.title ?? "t",
  title: "t",
  file: "tests/login.spec.ts",
  project: "chromium",
  outcome: "unexpected",
  retries: 0,
  durationMs: 100,
  ...over,
});

const run = (tests: TestRecord[]): RunRecord => ({
  runId: "r1",
  startedAt: "2026-12-06T00:00:00.000Z",
  status: "failed",
  tests,
});

const fingerprints: FingerprintFile = {
  version: 1,
  pages: {
    LoginPage: {
      url: "https://example.com/login",
      auth: false,
      generatedAt: "2026-12-06T00:00:00.000Z",
      elements: {
        loginButton: {
          locator: 'getByRole("button", { name: "Login" })',
          fingerprint: { tag: "button", role: "button", name: "Login" },
        },
      },
    },
  },
};

describe("normalizeLocator", () => {
  it("treats Playwright's single quotes and our double quotes as equal", () => {
    expect(normalizeLocator(`getByRole('button', { name: 'Login' })`)).toBe(
      normalizeLocator(`getByRole("button", { name: "Login" })`),
    );
  });

  it("handles escaped quotes inside CSS selectors", () => {
    expect(normalizeLocator(`locator('[data-test="x"]')`)).toBe(normalizeLocator(`locator("[data-test=\\"x\\"]")`));
  });
});

describe("findBrokenLocators", () => {
  it("maps a failed locator to its page object property and counts its tests", () => {
    const result = findBrokenLocators(
      run([
        rec({ title: "smoke", locator: `getByRole('button', { name: 'Login' })`, locatorIssue: "not-found" }),
        rec({ title: "flow", locator: `getByRole('button', { name: 'Login' })`, locatorIssue: "not-found" }),
      ]),
      fingerprints,
    );

    expect(result).toHaveLength(1);
    expect(result[0].owners).toEqual([{ page: "LoginPage", prop: "loginButton" }]);
    expect(result[0].tests.map((t) => t.title)).toEqual(["smoke", "flow"]);
  });

  it("matches a locator with a chained .first()", () => {
    const [b] = findBrokenLocators(
      run([rec({ locator: `getByRole('button', { name: 'Login' }).first()`, locatorIssue: "not-found" })]),
      fingerprints,
    );
    expect(b.owners).toEqual([{ page: "LoginPage", prop: "loginButton" }]);
  });

  it("reports hand-written locators without owners", () => {
    const [b] = findBrokenLocators(
      run([rec({ locator: `locator('#legacy')`, locatorIssue: "not-found" })]),
      fingerprints,
    );
    expect(b.owners).toEqual([]);
  });

  it("ignores tests that passed or flaked", () => {
    const result = findBrokenLocators(
      run([
        rec({ outcome: "expected", locator: `getByRole('button', { name: 'Login' })`, locatorIssue: "not-found" }),
        rec({ outcome: "flaky", locator: `getByRole('button', { name: 'Login' })`, locatorIssue: "not-found" }),
      ]),
      fingerprints,
    );
    expect(result).toEqual([]);
  });
});
