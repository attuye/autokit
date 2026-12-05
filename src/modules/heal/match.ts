import type { RawElement } from "../../core/domReader.js";
import type { Fingerprint } from "../../core/fingerprint.js";
import { similarity } from "./similarity.js";

export interface Score {
  el: RawElement;
  confidence: number; // 0..1
  matched: string[];  // signals that matched exactly
  changed: string[];  // signals that differ, e.g. name "Sign in" → "Login"
}

type Key = keyof RawElement;

// [signal, points, label]
const EXACT: [Key, number, string][] = [
  ["testId", 40, "test id"],
  ["dataTest", 35, "data-test"],
  ["id", 30, "id"],
  ["nameAttr", 25, "name attribute"],
  ["role", 15, "role"],
  ["form", 10, "form"],
  ["tag", 5, "tag"],
  ["type", 5, "type"],
  ["heading", 5, "section heading"],
];

const FUZZY: [Key, number, string][] = [
  ["name", 20, "name"],
  ["label", 15, "label"],
  ["placeholder", 10, "placeholder"],
  ["text", 10, "text"],
];

const show = (v: unknown) => (v ? JSON.stringify(v) : "none");

export function scoreCandidate(fp: Fingerprint, el: RawElement): Score {
  let score = 0;
  let max = 0;
  const matched: string[] = [];
  const changed: string[] = [];

  for (const [key, points, label] of EXACT) {
    const want = fp[key];
    if (!want) continue;
    max += points;
    const got = el[key];
    if (got === want) {
      score += points;
      matched.push(label);
    } else {
      changed.push(`${label} ${show(want)} → ${show(got)}`);
      if (key === "role" && got) score -= 20; // a different kind of element
      if (key === "type" && got) score -= 15; // e.g. password vs text input
      if (key === "tag") score -= 5;
    }
  }

  for (const [key, points, label] of FUZZY) {
    const want = fp[key] as string | undefined;
    if (!want) continue;
    max += points;
    const got = (el[key] as string) || "";
    const s = similarity(want, got);
    score += s * points;
    if (s === 1) matched.push(label);
    else changed.push(`${label} ${show(want)} → ${show(got)}`);
  }

  const confidence = max ? Math.max(0, Math.min(1, score / max)) : 0;
  return { el, confidence, matched, changed };
}

export function rankCandidates(fp: Fingerprint, elements: RawElement[]): Score[] {
  return elements.map((el) => scoreCandidate(fp, el)).sort((a, b) => b.confidence - a.confidence);
}