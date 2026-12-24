import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { templatesDir } from "../../core/templates.js";
import { autokitVersion } from "../../core/version.js";
import {
  isValidGithub,
  normalizeGithub,
  isValidScope,
  newPlatformConfig,
  PLATFORM_CONFIG,
  writePlatformConfig,
} from "./config.js";
import { copyTemplate } from "./copyTemplate.js";
import { type SyncState, syncNote, syncPlatform } from "./sync.js";

export interface PlatformAnswers {
  scope: string; // "@acme-qa"
  owners: string[]; // ["@acme/qa-leads"]
}

export interface PlatformInitResult {
  created: string[];
  kept: string[];
  gitignoreAdded: string[];
  codeowners: SyncState;
}

// What a freshly created GitHub repository may already contain
const ALLOWED_EXISTING = new Set([
  ".git",
  ".github",
  ".gitignore",
  ".gitattributes",
  ".editorconfig",
  "README.md",
  "LICENSE",
  "LICENSE.md",
]);

// "acme-qa" → "@acme-qa"; spaces and capitals are not allowed in npm scopes
export function normalizeScope(input: string): string {
  const scope = input.trim().toLowerCase();
  return scope.startsWith("@") ? scope : `@${scope}`;
}

// A suggestion from the folder name: "Acme QA" → "@acme-qa"
export function scopeFromFolder(dir: string): string {
  const name = basename(dir)
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-._]+|-+$/g, "");
  return `@${name || "qa-platform"}`;
}

// "attuye, @acme/qa-leads" → ["@attuye", "@acme/qa-leads"]
export function parseOwners(input: string): string[] {
  return input
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(normalizeGithub);
}

export async function checkFolder(dir: string, force = false): Promise<void> {
  if (existsSync(join(dir, PLATFORM_CONFIG))) {
    throw new Error(
      `This folder is already a QA platform (${PLATFORM_CONFIG} exists). Add products with "autokit add product".`,
    );
  }
  if (existsSync(join(dir, "package.json"))) {
    throw new Error(
      `This folder already has a package.json, so it is an existing project. Run "autokit init --platform" in an empty folder or a new repository.`,
    );
  }
  const others = (await readdir(dir)).filter((name) => !ALLOWED_EXISTING.has(name));
  if (others.length && !force) {
    throw new Error(
      `This folder is not empty: ${others.join(", ")}. Run in an empty folder, or add --force to set up the platform around these files (nothing is overwritten).`,
    );
  }
}

// Adds the template's .gitignore lines that an existing .gitignore lacks (e.g. GitHub's Node template has no .autokit/)
async function mergeGitignore(dir: string): Promise<string[]> {
  const template = await readFile(join(templatesDir(), "platform", "root", "dot.gitignore"), "utf8");
  const required = template
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  const file = join(dir, ".gitignore");
  const current = await readFile(file, "utf8");
  const have = new Set(current.split(/\r?\n/).map((l) => l.trim()));
  const missing = required.filter((l) => !have.has(l));
  if (missing.length) {
    const eol = current.includes("\r\n") ? "\r\n" : "\n"; // keep the file's own line endings
    const sep = current && !current.endsWith("\n") ? eol : "";
    await writeFile(file, `${current}${sep}${eol}# Added by AutoKit${eol}${missing.join(eol)}${eol}`);
  }
  return missing;
}

// Creates the platform in dir: root files, the organization packages and autokit.platform.json
export async function createPlatform(
  dir: string,
  answers: PlatformAnswers,
  force = false,
): Promise<PlatformInitResult> {
  await checkFolder(dir, force);
  const platform = join(templatesDir(), "platform");
  const replacements = { "@scope": answers.scope, __AUTOKIT_VERSION__: autokitVersion };

  const root = await copyTemplate(join(platform, "root"), dir, replacements);
  const packages = await copyTemplate(join(platform, "packages"), join(dir, "packages"), replacements);
  await writePlatformConfig(dir, newPlatformConfig(answers.scope, answers.owners));
  const gitignoreAdded = root.kept.includes(".gitignore") ? await mergeGitignore(dir) : [];
  // A new GitHub repository may already have .github/CODEOWNERS: sync keeps one that AutoKit did not write
  const { codeowners } = await syncPlatform(dir);

  return {
    created: [PLATFORM_CONFIG, ...root.created, ...packages.created.map((f) => `packages/${f}`)],
    kept: root.kept,
    gitignoreAdded,
    codeowners,
  };
}

// "packages/qa-data/src/index.ts" → "packages/qa-data/", so the summary lists folders, not every file
function summarize(paths: string[]): string[] {
  const shown = paths.map((p) => {
    const parts = p.split("/");
    return parts[0] === "packages" && parts.length > 2 ? `packages/${parts[1]}/` : p;
  });
  return [...new Set(shown)];
}

export interface InitPlatformOptions {
  cwd: string;
  yes?: boolean;
  force?: boolean;
  scope?: string;
  owners?: string;
}

export async function runInitPlatform(opts: InitPlatformOptions): Promise<void> {
  await checkFolder(opts.cwd, opts.force); // before any question: no point asking for a folder that won't work

  const rl = opts.yes ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q: string, def = "") => {
    if (!rl) return def;
    const a = (await rl.question(def ? `${q} (${def}): ` : `${q}: `)).trim();
    return a || def;
  };

  try {
    let scope = normalizeScope(
      opts.scope ?? (await ask("npm scope for the repository's packages", scopeFromFolder(opts.cwd))),
    );
    while (!isValidScope(scope)) {
      if (!rl)
        throw new Error(
          `--scope "${scope}" is not an npm scope: use lowercase letters, digits and hyphens, e.g. @acme-qa`,
        );
      scope = normalizeScope(await ask("Please enter a scope like @acme-qa"));
    }

    let owners = parseOwners(
      opts.owners ?? (await ask("GitHub users or teams who own the shared packages, e.g. @acme/qa-leads")),
    );
    while (!owners.length || !owners.every(isValidGithub)) {
      if (!rl) throw new Error(`--owners needs GitHub users or teams, e.g. --owners @acme/qa-leads or --owners attuye`);
      owners = parseOwners(await ask("Please enter at least one GitHub @user or @org/team"));
    }
    console.log("");

    const result = await createPlatform(opts.cwd, { scope, owners }, opts.force);
    console.log(`✔ Created a QA platform for ${scope}`);
    for (const line of summarize(result.created)) console.log(`    ${line}`);
    const note = syncNote(result.codeowners);
    if (note) console.log(note);
    for (const file of result.kept) console.log(`• kept ${file} (already here)`);
    if (result.gitignoreAdded.length) console.log(`• added to .gitignore: ${result.gitignoreAdded.join(", ")}`);

    console.log(`
Next steps:
  npm install
  npx playwright install chromium
  copy .env.example to .env and fill it in   (cmd: copy .env.example .env · PowerShell: Copy-Item .env.example .env)
  npx autokit add product <name>
  on GitHub, add the QA_ENV secret that .github/workflows/qa.yml uses (its first lines say how)`);
  } finally {
    rl?.close();
  }
}
