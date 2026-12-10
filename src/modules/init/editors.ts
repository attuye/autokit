const REPORTER = '["@addisverify/autokit/reporter"]';
const ANCHOR = /defineConfig\(\s*\{/;

export type EditStatus = "already" | "added" | "manual";

// Adds the AutoKit reporter to a Playwright config, for the common shapes only
export function addReporter(text: string): { text: string; status: EditStatus } {
  if (/autokit\/reporter/.test(text)) return { text, status: "already" };

  // reporter: [ ... ]
  const arr = text.match(/reporter\s*:\s*\[/);
  if (arr) {
    const i = arr.index! + arr[0].length;
    return { text: `${text.slice(0, i)}${REPORTER}, ${text.slice(i)}`, status: "added" };
  }

  // reporter: "html"
  const str = text.match(/reporter\s*:\s*(["'`])([^"'`]+)\1/);
  if (str) {
    return { text: text.replace(str[0], `reporter: [["${str[2]}"], ${REPORTER}]`), status: "added" };
  }

  // no reporter at all: add one next to defineConfig({
  if (!/reporter\s*:/.test(text)) {
    const def = text.match(ANCHOR);
    if (def) {
      const i = def.index! + def[0].length;
      return { text: `${text.slice(0, i)}\n  reporter: [["list"], ${REPORTER}],${text.slice(i)}`, status: "added" };
    }
  }

  return { text, status: "manual" }; // e.g. reporter: process.env.CI ? ... : ...
}

// Adds retries: 1 only when no retries setting exists; never changes an existing one
export function ensureRetries(text: string): { text: string; status: "present" | "added" | "manual"; value?: string } {
  const existing = text.match(/retries\s*:\s*([^,\n}]+)/);
  if (existing) return { text, status: "present", value: existing[1].trim() };
  const def = text.match(ANCHOR);
  if (!def) return { text, status: "manual" };
  const i = def.index! + def[0].length;
  return { text: `${text.slice(0, i)}\n  retries: 1,${text.slice(i)}`, status: "added" };
}

export function ensureGitignore(text: string): { text: string; status: "already" | "added" } {
  if (text.split(/\r?\n/).some((l) => /^\/?\.autokit\/?$/.test(l.trim()))) return { text, status: "already" };
  const sep = text && !text.endsWith("\n") ? "\n" : "";
  return { text: `${text}${sep}.autokit/\n`, status: "added" };
}
