import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import type { FullConfig, FullResult, Reporter, Suite, TestCase, TestResult } from "@playwright/test/reporter";

export interface TestRecord {
  key: string;
  title: string;
  file: string;
  project: string;
  outcome: "expected" | "unexpected" | "flaky" | "skipped";
  retries: number;
  durationMs: number;
  error?: string;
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
    const project = test.parent.project()?.name ?? "";
    const file = relative(this.rootDir, test.location.file).replace(/\\/g, "/");
    const title = test.titlePath().slice(3).join(" › ");
    const key = `${project}|${file}|${title}`;
    const prev = this.tests.get(key);

    this.tests.set(key, {
      key, title, file, project,
      outcome: test.outcome(),
      retries: result.retry,
      durationMs: (prev?.durationMs ?? 0) + result.duration,
      error: result.error?.message
        ? stripAnsi(result.error.message).split("\n")[0].slice(0, 300)
        : prev?.error,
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