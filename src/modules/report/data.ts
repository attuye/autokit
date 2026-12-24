import { analyzeRun, unexplained, type Finding } from "../analyze/patterns.js";
import { analyze, type TestStats } from "../flaky/analyze.js";
import { CATEGORY_LABEL, categorize, groupFailures } from "../flaky/categorize.js";
import type { RunRecord, TestRecord } from "../flaky/reporter.js";
import { slowTests, type SlowTest } from "../flaky/slow.js";
import { summarizePerf, type PerfRecord, type PerfSummary } from "../perf/results.js";

export interface RunSummary {
  startedAt: string;
  status: string;
  total: number;
  passed: number;
  flaky: number;
  failed: number;
  skipped: number;
  passRate: number; // (passed + flaky) / tests that ran
  testTimeMs: number; // summed, not wall-clock
}

export interface FailureGroupView {
  label: string;
  file?: string;
  error?: string;
  tests: { title: string; file: string }[];
}

export interface ReportData {
  project: string;
  generatedAt: string;
  run: RunSummary;
  history: RunSummary[];
  findings: Finding[];
  unexplained: number;
  failureGroups: FailureGroupView[];
  flaky: TestStats[];
  failing: TestStats[];
  slow: SlowTest[];
  tests: TestRecord[];
  ownership?: OwnershipOptions; // QA platforms only: what the Product, Module and Team filters offer
}

export function summarize(run: RunRecord): RunSummary {
  const count = (o: TestRecord["outcome"]) => run.tests.filter((t) => t.outcome === o).length;
  const passed = count("expected");
  const flaky = count("flaky");
  const failed = count("unexpected");
  const skipped = count("skipped");
  const ran = passed + flaky + failed;
  return {
    startedAt: run.startedAt,
    status: run.status,
    total: run.tests.length,
    passed,
    flaky,
    failed,
    skipped,
    passRate: ran ? (passed + flaky) / ran : 0,
    testTimeMs: run.tests.reduce((sum, t) => sum + t.durationMs, 0),
  };
}

export function buildReportData(runs: RunRecord[], project: string, now = new Date()): ReportData {
  const run = runs[runs.length - 1];
  const previous = runs.length > 1 ? runs[runs.length - 2] : undefined;
  const findings = analyzeRun(run, previous);

  const failed = run.tests.filter((t) => t.outcome === "unexpected");
  const groups = groupFailures(
    failed.map((t) => ({ category: categorize(t.error), file: t.file, lastError: t.error, title: t.title })),
  );

  const stats = analyze(runs, 3);
  const order = { unexpected: 0, flaky: 1, expected: 2, skipped: 3 } as const;

  return {
    project,
    generatedAt: now.toISOString(),
    run: summarize(run),
    history: runs.slice(-20).map(summarize),
    findings,
    unexplained: unexplained(run, findings).length,
    failureGroups: groups.map((g) => ({
      label: CATEGORY_LABEL[g.category],
      file: g.file,
      error: g.error,
      tests: g.tests.map((t) => ({ title: t.title, file: t.file })),
    })),
    flaky: stats.filter((s) => s.verdict === "flaky"),
    failing: stats.filter((s) => s.verdict === "failing"),
    slow: slowTests(runs).slice(0, 10),
    // Failures first, then flaky, passed, skipped
    tests: [...run.tests].sort((a, b) => order[a.outcome] - order[b.outcome] || a.title.localeCompare(b.title)),
    ownership: ownershipOptions(run.tests),
  };
}

// ---------- QA platforms: product, module and team ----------

export interface OwnershipOptions {
  products: string[];
  modules: string[]; // "product/module": a module name alone can repeat across products
  teams: string[];
}

export const moduleKey = (t: Pick<TestRecord, "product" | "module">) => `${t.product}/${t.module}`;

const sortedUnique = (values: (string | undefined)[]) =>
  [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));

/** The values the filters offer; undefined outside a QA platform, where no test has a product. */
export function ownershipOptions(tests: TestRecord[]): OwnershipOptions | undefined {
  const owned = tests.filter((t) => t.product && t.module);
  if (!owned.length) return undefined;
  return {
    products: sortedUnique(owned.map((t) => t.product)),
    modules: sortedUnique(owned.map(moduleKey)),
    teams: sortedUnique(owned.map((t) => t.team)),
  };
}

export interface ModuleSummary extends Omit<RunSummary, "status"> {
  product: string;
  module: string;
  team?: string;
  // startedAt: the run this row comes from. A run of only some modules (run --affected, run --team) leaves the
  // others as they were, so each module shows its own latest run.
}

/** One row per module, from the latest run that ran it: what a team lead scans. Sorted by product, module. */
export function moduleSummaries(runs: RunRecord[]): ModuleSummary[] {
  const rows = new Map<string, ModuleSummary>();
  for (const run of [...runs].reverse()) {
    const groups = new Map<string, TestRecord[]>();
    for (const t of run.tests) {
      if (!t.product || !t.module || rows.has(moduleKey(t))) continue;
      groups.set(moduleKey(t), [...(groups.get(moduleKey(t)) ?? []), t]);
    }
    for (const [key, tests] of groups) {
      const { status: _status, ...counts } = summarize({ ...run, tests });
      const team = tests.find((t) => t.team)?.team;
      rows.set(key, { product: tests[0].product!, module: tests[0].module!, team, ...counts });
    }
  }
  return [...rows.values()].sort((a, b) => a.product.localeCompare(b.product) || a.module.localeCompare(b.module));
}

// ---------- areas (tabs) ----------

export type Area = "ui" | "api";
export const AREAS: Area[] = ["ui", "api"];
export const AREA_LABEL: Record<Area, string> = { ui: "UI", api: "API" };

/** api: project or path names "api". setup: excluded. Everything else: ui. */
export function areaOf(t: Pick<TestRecord, "project" | "file">): Area | undefined {
  const project = (t.project ?? "").toLowerCase();
  if (project === "setup" || /\.setup\.[cm]?[jt]s$/i.test(t.file)) return undefined;
  if (/\bapi\b/.test(project) || /(^|[\\/._-])api([\\/._-]|$)/i.test(t.file)) return "api";
  return "ui";
}

/** The same run, keeping only one area's tests. */
function runForArea(run: RunRecord, area: Area): RunRecord {
  return { ...run, tests: run.tests.filter((t) => areaOf(t) === area) };
}

export interface FullReport {
  project: string;
  generatedAt: string;
  ui?: ReportData; // undefined = no UI tests in the history
  modules?: ModuleSummary[]; // QA platforms only: one row per module, UI and API together
  api?: ReportData;
  perf?: PerfReport; // undefined = no k6 results
}

export function buildFullReport(
  runs: RunRecord[],
  project: string,
  now = new Date(),
  perf: PerfRecord[] = [],
): FullReport {
  const forArea = (area: Area) => {
    const own = runs.map((r) => runForArea(r, area)).filter((r) => r.tests.length > 0);
    return own.length ? buildReportData(own, project, now) : undefined;
  };
  const modules = moduleSummaries(runs);
  return {
    project,
    generatedAt: now.toISOString(),
    modules: modules.length ? modules : undefined,
    ui: forArea("ui"),
    api: forArea("api"),
    perf: buildPerf(perf),
  };
}

// ---------- performance ----------

export interface PerfScenarioView {
  key: string; // "pet|smoke"
  latest: PerfSummary;
  history: PerfSummary[]; // oldest first, at most 20
}

export interface PerfReport {
  scenarios: PerfScenarioView[]; // newest first
  failed: number; // latest runs with a failed threshold
  warned: number; // latest runs with failed checks only
}

export function buildPerf(records: PerfRecord[]): PerfReport | undefined {
  if (!records.length) return undefined;
  const groups = new Map<string, PerfSummary[]>();
  for (const r of records) {
    const key = `${r.scenario}|${r.profile ?? ""}`;
    groups.set(key, [...(groups.get(key) ?? []), summarizePerf(r)]);
  }
  const scenarios = [...groups]
    .map(([key, list]) => {
      const history = list.sort((a, b) => a.finishedAt.localeCompare(b.finishedAt)).slice(-20);
      return { key, latest: history[history.length - 1], history };
    })
    .sort((a, b) => b.latest.finishedAt.localeCompare(a.latest.finishedAt));
  return {
    scenarios,
    failed: scenarios.filter((s) => s.latest.status === "fail").length,
    warned: scenarios.filter((s) => s.latest.status === "warn").length,
  };
}
