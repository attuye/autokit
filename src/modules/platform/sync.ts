import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { CODEOWNERS_HEADER, CODEOWNERS_MARKER, renderCodeowners } from "./codeowners.js";
import { findPlatformRoot, PLATFORM_CONFIG, readPlatformConfig } from "./config.js";

export const CODEOWNERS_FILE = ".github/CODEOWNERS";

// unchanged: already right · created / updated: written (or, without write, would be) ·
// foreign: a CODEOWNERS that AutoKit did not write, left alone unless forced
export type SyncState = "unchanged" | "created" | "updated" | "foreign";

export interface SyncResult {
  codeowners: SyncState;
  expected: string; // what AutoKit would write
  current?: string; // what is there now (line endings normalized)
}

export interface SyncOptions {
  write?: boolean; // false: only report what would change (sync --check)
  force?: boolean; // replace a CODEOWNERS that AutoKit did not write
}

// Brings the generated files in line with autokit.platform.json. Today that is CODEOWNERS; the CI module list
// joins it in milestone 5.
export async function syncPlatform(root: string, options: SyncOptions = {}): Promise<SyncResult> {
  const { write = true, force = false } = options;
  const expected = renderCodeowners(await readPlatformConfig(root));
  const file = join(root, CODEOWNERS_FILE);
  // A Windows checkout may turn LF into CRLF: that is not a change
  const current = existsSync(file) ? (await readFile(file, "utf8")).replace(/\r\n/g, "\n") : undefined;

  let codeowners: SyncState;
  if (current === undefined) codeowners = "created";
  else if (current === expected) codeowners = "unchanged";
  else if (!current.startsWith(CODEOWNERS_MARKER) && !force) codeowners = "foreign";
  else codeowners = "updated";

  if (write && (codeowners === "created" || codeowners === "updated")) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, expected);
  }
  return { codeowners, expected, current };
}

// The line init and the add commands print about CODEOWNERS, if any: they sync it but never fail over it
export function syncNote(state: SyncState): string | undefined {
  if (state === "created" || state === "updated")
    return `    ${CODEOWNERS_FILE}   who reviews what, from ${PLATFORM_CONFIG}`;
  if (state === "foreign") {
    return `• ${CODEOWNERS_FILE} was not written by AutoKit: left as it is ("npx autokit sync --force" replaces it)`;
  }
  return undefined;
}

// "+ rule" for rules sync would add, "- rule" for rules it would remove. Spaces are collapsed, so a new longer
// path that re-aligns the column does not list every line; the header and blank lines are left out.
export function describeChanges(current: string, expected: string): string[] {
  const rules = (text: string) =>
    text
      .split("\n")
      .map((l) => l.trim().replace(/\s+/g, " "))
      .filter((l) => l && !CODEOWNERS_HEADER.includes(l));
  const now = new Set(rules(current));
  const next = new Set(rules(expected));
  return [
    ...[...now].filter((l) => !next.has(l)).map((l) => `- ${l}`),
    ...[...next].filter((l) => !now.has(l)).map((l) => `+ ${l}`),
  ];
}

export async function runSync(opts: { cwd: string; check?: boolean; force?: boolean }): Promise<void> {
  const root = findPlatformRoot(opts.cwd);
  const result = await syncPlatform(root, { write: !opts.check, force: opts.force });
  const state = result.codeowners;

  if (state === "foreign") {
    throw new Error(
      `${CODEOWNERS_FILE} was not written by AutoKit, so it was left alone. Put its owners in ${PLATFORM_CONFIG} (owners, teams), then run "npx autokit sync --force" to replace it.`,
    );
  }

  if (opts.check) {
    if (state === "unchanged") {
      console.log(`✔ ${CODEOWNERS_FILE} is up to date`);
      return;
    }
    if (result.current !== undefined) {
      for (const line of describeChanges(result.current, result.expected)) console.error(`    ${line}`);
    }
    const problem = state === "created" ? "is missing" : `does not match ${PLATFORM_CONFIG}`;
    throw new Error(`${CODEOWNERS_FILE} ${problem}. Run "npx autokit sync" and commit the result.`);
  }

  if (state === "unchanged") console.log(`✔ ${CODEOWNERS_FILE} is already up to date`);
  else console.log(`✔ ${state === "created" ? "Created" : "Updated"} ${CODEOWNERS_FILE} from ${PLATFORM_CONFIG}`);
}
