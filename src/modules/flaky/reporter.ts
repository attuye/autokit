import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from "@playwright/test/reporter";

export interface TestRecord {
  key: string;
  title: string;
  file: string;
  project: string;
  // From the project's metadata in a QA platform (defineModuleProject); absent elsewhere
  product?: string;
  module?: string;
  team?: string;
  outcome: "expected" | "unexpected" | "flaky" | "skipped";
  retries: number;
  durationMs: number;
  error?: string;
  locator?: string; // locator from the error, if any
  locatorIssue?: "not-found" | "ambiguous"; // only set for locator problems
  httpStatus?: { expected: number; received: number }; // from expect(res.status()).toBe(...) failures
}

export interface RunRecord {
  runId: string;
  startedAt: string;
  status: FullResult["status"];
  tests: TestRecord[];
}

export interface FlakyReporterOptions {
  historyFile?: string;
}

const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");
const LOCATOR_LINE = /^\s*Locator: (.+)$/m;
const WAITING_LINE = /waiting for (.+)$/m;

// product, module and team from a platform project's metadata; strings only, so other metadata is ignored
export function ownershipOf(
  metadata: Record<string, unknown> | undefined,
): Pick<TestRecord, "product" | "module" | "team"> {
  const text = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  return { product: text(metadata?.product), module: text(metadata?.module), team: text(metadata?.team) };
}

// Distinguishes "the locator is broken" from "the element was found but the assertion failed"
export function locatorFailure(msg: string): { locator: string; issue: "not-found" | "ambiguous" } | undefined {
  const locator = (msg.match(LOCATOR_LINE) ?? msg.match(WAITING_LINE))?.[1]?.trim();
  if (!locator) return undefined;
  if (/strict mode violation/i.test(msg)) return { locator, issue: "ambiguous" };
  if (/element\(s\) not found/i.test(msg) || /locator\.\w+: .*timeout/i.test(msg))
    return { locator, issue: "not-found" };
  return undefined;
}

// "Expected: 200 / Received: 404" from a failed status assertion
export function httpStatusOf(msg: string): { expected: number; received: number } | undefined {
  const m = msg.match(/Expected:\s*(\d{3})\s*\n\s*Received:\s*(\d{3})/);
  if (!m) return undefined;
  const expected = Number(m[1]);
  const received = Number(m[2]);
  const isHttp = (n: number) => n >= 100 && n < 600;
  return isHttp(expected) && isHttp(received) ? { expected, received } : undefined;
}

export default class FlakyReporter implements Reporter {
  private historyFile: string;
  private rootDir = process.cwd();
  private startedAt = new Date();
  private tests = new Map<string, TestRecord>();

  constructor(options: FlakyReporterOptions = {}) {
    this.historyFile = options.historyFile ?? ".autokit/runs.jsonl";
  }

  printsToStdio() {
    return false; // keep the normal list/line reporter output
  }

  onBegin(config: FullConfig, _suite: Suite) {
    const base = config.configFile ? dirname(config.configFile) : process.cwd();
    this.rootDir = base;
    this.historyFile = resolve(base, this.historyFile);
    this.startedAt = new Date();
  }

  onTestEnd(test: TestCase, result: TestResult) {
    // Called once per attempt; the last call holds the final outcome
    const projectConfig = test.parent.project();
    const project = projectConfig?.name ?? "";
    const file = relative(this.rootDir, test.location.file).replace(/\\/g, "/");
    const title = test.titlePath().slice(3).join(" › ");
    const key = `${project}|${file}|${title}`;
    const prev = this.tests.get(key);
    const fullError = stripAnsi(result.errors.map((e) => e.message ?? "").join("\n"));
    const broken = fullError ? locatorFailure(fullError) : undefined;
    const status = fullError ? httpStatusOf(fullError) : undefined;

    this.tests.set(key, {
      key,
      title,
      file,
      project,
      ...ownershipOf(projectConfig?.metadata),
      outcome: test.outcome(),
      retries: result.retry,
      durationMs: (prev?.durationMs ?? 0) + result.duration,
      error: (() => {
        const first = result.error?.message ? stripAnsi(result.error.message).split("\n")[0] : undefined;
        if (status)
          return `HTTP ${status.received} (expected ${status.expected})${first ? `: ${first}` : ""}`.slice(0, 300);
        return first?.slice(0, 300) ?? prev?.error;
      })(),
      httpStatus: status,
      locator: broken?.locator,
      locatorIssue: broken?.issue,
    });
  }

  onEnd(result: FullResult) {
    const run: RunRecord = {
      runId: this.startedAt.toISOString(),
      startedAt: this.startedAt.toISOString(),
      status: result.status,
      tests: [...this.tests.values()],
    };
    mkdirSync(dirname(this.historyFile), { recursive: true });
    appendFileSync(this.historyFile, JSON.stringify(run) + "\n", "utf8");
  }
}
