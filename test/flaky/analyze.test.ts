import { describe, expect, it } from "vitest";
import type { TestRecord } from "../../src/modules/flaky/reporter.js";
import { analyze } from "../../src/modules/flaky/analyze.js";
import { rec, run } from "../helpers.js";

type Outcome = TestRecord["outcome"];
const history = (outcomes: Outcome[]) =>
  outcomes.map((outcome, i) =>
    run([rec({ title: "login", outcome, error: outcome === "unexpected" ? "boom" : undefined })], i),
  );

const verdictOf = (outcomes: Outcome[], minRuns = 3) => analyze(history(outcomes), minRuns)[0]?.verdict;

describe("analyze", () => {
  it("marks a test failing in the last 3 runs as failing, not flaky", () => {
    expect(verdictOf(["unexpected", "unexpected", "unexpected"])).toBe("failing");
  });

  it("marks a test that passed on retry as flaky", () => {
    expect(verdictOf(["expected", "flaky", "expected"])).toBe("flaky");
  });

  it("marks a test that keeps flipping as flaky", () => {
    expect(verdictOf(["expected", "unexpected", "expected", "unexpected"])).toBe("flaky");
  });

  it("treats one failure that was then fixed as stable", () => {
    expect(verdictOf(["unexpected", "expected", "expected"])).toBe("stable");
  });

  it("ignores tests with fewer runs than --min-runs", () => {
    expect(analyze(history(["unexpected", "unexpected"]), 3)).toEqual([]);
  });

  it("ignores skipped runs", () => {
    expect(verdictOf(["skipped", "skipped", "expected", "expected", "expected"])).toBe("stable");
  });

  it("keeps the last error for reporting", () => {
    const [s] = analyze(history(["unexpected", "unexpected", "unexpected"]), 3);
    expect(s.lastError).toBe("boom");
  });
});
