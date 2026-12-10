import type { RunRecord, TestRecord } from "./reporter.js";

export interface SlowTest {
  key: string;
  title: string;
  file: string;
  project: string;
  runs: number;
  medianMs: number;
  maxMs: number;
  neverPassed: boolean;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function slowTests(runs: RunRecord[]): SlowTest[] {
  const byKey = new Map<string, { last: TestRecord; passing: number[]; all: number[] }>();
  for (const run of runs) {
    for (const t of run.tests) {
      if (t.outcome === "skipped") continue;
      const e = byKey.get(t.key) ?? { last: t, passing: [], all: [] };
      e.all.push(t.durationMs);
      if (t.outcome === "expected") e.passing.push(t.durationMs);
      e.last = t;
      byKey.set(t.key, e);
    }
  }

  return [...byKey.entries()]
    .map(([key, e]) => {
      const durations = e.passing.length ? e.passing : e.all;
      return {
        key,
        title: e.last.title,
        file: e.last.file,
        project: e.last.project,
        runs: e.all.length,
        medianMs: median(durations),
        maxMs: Math.max(...durations),
        neverPassed: e.passing.length === 0,
      };
    })
    .sort((a, b) => b.medianMs - a.medianMs);
}

export function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  return `${Math.floor(s / 60)}m ${String(Math.floor(s % 60)).padStart(2, "0")}s`;
}
