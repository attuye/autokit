export type FailureCategory =
  "timeout" | "assertion" | "http" | "missing-file" | "stale-page-object" | "config" | "network" | "other";

export const CATEGORY_LABEL: Record<FailureCategory, string> = {
  timeout: "timeout",
  assertion: "assertion failed",
  http: "unexpected HTTP status",
  "missing-file": "missing file",
  "stale-page-object": "spec uses a name its page object no longer has",
  config: "config/code error",
  network: "network error",
  other: "other",
};

// Order matters: first match wins (e.g. ETIMEDOUT is network, not timeout)
const RULES: [FailureCategory, RegExp][] = [
  ["missing-file", /ENOENT|no such file or directory/i],
  ["network", /net::ERR_|ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|socket hang up/i],
  // A kept spec calls loginPage.oldName after gen-ui renamed or dropped it (before config: it is also a TypeError)
  ["stale-page-object", /Locator object, was called with undefined|\b\w+Page\.\w+ is not a function/],
  [
    "config",
    /browserType\.launch|Unsupported .*channel|Executable doesn't exist|Cannot find module|ReferenceError|SyntaxError|TypeError|is not a function/i,
  ],
  ["timeout", /timeout (of )?\d+ms exceeded|TimeoutError/i],
  ["http", /^HTTP \d{3} \(expected \d{3}\)/],
  ["assertion", /expect\(|AssertionError/i],
];

export function categorize(error?: string): FailureCategory {
  if (!error) return "other";
  for (const [category, re] of RULES) if (re.test(error)) return category;
  return "other";
}

export interface FailureGroup<T> {
  category: FailureCategory;
  file?: string; // set when grouped by file
  error?: string; // representative error message
  tests: T[];
}

export function groupFailures<T extends { category: FailureCategory; file: string; lastError?: string }>(
  items: T[],
): FailureGroup<T>[] {
  const groups = new Map<string, FailureGroup<T>>();
  for (const t of items) {
    const byFile = t.category === "timeout" || t.category === "assertion";
    const key = byFile
      ? `${t.category}|${t.file}`
      : t.category === "http"
        ? `http|${(t.lastError ?? "").slice(0, 23)}` // "HTTP 404 (expected 200)"
        : `${t.category}|${(t.lastError ?? "").replace(/\d+/g, "N").slice(0, 120)}`;
    const g = groups.get(key) ?? {
      category: t.category,
      file: byFile ? t.file : undefined,
      error: t.lastError,
      tests: [],
    };
    g.tests.push(t);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.tests.length - a.tests.length);
}
