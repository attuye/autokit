import type { RunRecord } from "../flaky/reporter.js";
import type { FingerprintFile } from "../ui/fingerprints.js";

export interface Owner {
  page: string;
  prop: string;
}

export interface BrokenLocator {
  locator: string; // as Playwright printed it
  issue: "not-found" | "ambiguous";
  owners: Owner[]; // page object properties using this locator
  tests: { title: string; file: string }[];
}

// Same quotes and spacing, so Playwright's output matches our generated code
export const normalizeLocator = (s: string) => s.replace(/\\"/g, '"').replace(/'/g, '"').replace(/\s+/g, " ").trim();

export function findBrokenLocators(run: RunRecord, fp: FingerprintFile): BrokenLocator[] {
  // Index every generated locator, since one locator can belong to several pages
  const index = new Map<string, Owner[]>();
  for (const [page, record] of Object.entries(fp.pages)) {
    for (const [prop, el] of Object.entries(record.elements)) {
      const key = normalizeLocator(el.locator);
      index.set(key, [...(index.get(key) ?? []), { page, prop }]);
    }
  }

  const broken = new Map<string, BrokenLocator>();
  for (const t of run.tests) {
    if (t.outcome !== "unexpected" || !t.locator || !t.locatorIssue) continue;

    const norm = normalizeLocator(t.locator);
    let owners = index.get(norm);
    if (!owners) {
      // e.g. the test called .first() on a page object locator
      for (const [key, o] of index)
        if (norm.startsWith(key)) {
          owners = o;
          break;
        }
    }

    const entry = broken.get(norm) ?? { locator: t.locator, issue: t.locatorIssue, owners: owners ?? [], tests: [] };
    entry.tests.push({ title: t.title, file: t.file });
    broken.set(norm, entry);
  }

  return [...broken.values()].sort((a, b) => b.tests.length - a.tests.length);
}
