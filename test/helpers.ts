import type { RunRecord, TestRecord } from "../src/modules/flaky/reporter.js";

export const rec = (over: Partial<TestRecord>): TestRecord => ({
  key: over.title ?? "t",
  title: "t",
  file: "tests/login.spec.ts",
  project: "chromium",
  outcome: "expected",
  retries: 0,
  durationMs: 100,
  ...over,
});

export const run = (tests: TestRecord[], i = 0): RunRecord => ({
  runId: `r${i}`,
  startedAt: new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString(),
  status: "passed",
  tests,
});
