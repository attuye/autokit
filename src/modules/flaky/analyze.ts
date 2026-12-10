import { readFile } from "node:fs/promises";
import type { RunRecord, TestRecord } from "./reporter.js";
import { categorize, type FailureCategory } from "./categorize.js";

export type Verdict = "flaky" | "failing" | "stable";

export interface TestStats {
  key: string;
  title: string;
  file: string;
  project: string;
  runs: number;
  passed: number;
  failed: number;
  flakyRuns: number;
  flips: number;
  score: number; // 0..1
  verdict: Verdict;
  category: FailureCategory;
  lastError?: string;
}

export async function loadRuns(file: string, maxRuns = 50): Promise<RunRecord[]> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch {
    throw new Error(`No history at ${file}. Add the autokit reporter to playwright.config and run your tests first.`);
  }
  const runs: RunRecord[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    try {
      runs.push(JSON.parse(line) as RunRecord);
    } catch {
      /* skip broken line */
    }
  }
  return runs.slice(-maxRuns);
}

export function analyze(runs: RunRecord[], minRuns = 3): TestStats[] {
  const byKey = new Map<string, TestRecord[]>();
  for (const run of runs) {
    for (const t of run.tests) {
      if (t.outcome === "skipped") continue;
      const list = byKey.get(t.key) ?? [];
      list.push(t);
      byKey.set(t.key, list);
    }
  }

  const stats: TestStats[] = [];
  for (const [key, recs] of byKey) {
    if (recs.length < minRuns) continue;

    const ok = recs.map((r) => r.outcome !== "unexpected");
    let flips = 0;
    for (let i = 1; i < ok.length; i++) if (ok[i] !== ok[i - 1]) flips++;

    const passed = recs.filter((r) => r.outcome === "expected").length;
    const flakyRuns = recs.filter((r) => r.outcome === "flaky").length;
    const failed = recs.filter((r) => r.outcome === "unexpected").length;
    const lastN = recs.slice(-3);
    const consistentlyFailing = lastN.length === 3 && lastN.every((r) => r.outcome === "unexpected");

    const verdict: Verdict = consistentlyFailing ? "failing" : flakyRuns > 0 || flips >= 2 ? "flaky" : "stable";
    const last = recs[recs.length - 1];
    const lastError = [...recs].reverse().find((r) => r.error)?.error;

    stats.push({
      key,
      title: last.title,
      file: last.file,
      project: last.project,
      runs: recs.length,
      passed,
      failed,
      flakyRuns,
      flips,
      score: Math.min(1, (flakyRuns + flips) / recs.length),
      verdict,
      category: categorize(lastError),
      lastError,
    });
  }

  const order: Record<Verdict, number> = { flaky: 0, failing: 1, stable: 2 };
  return stats.sort((a, b) => order[a.verdict] - order[b.verdict] || b.score - a.score);
}
