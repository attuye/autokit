import { execSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export type Level = "ok" | "warn" | "fail" | "info";

export interface CheckResult {
  level: Level;
  title: string;
  detail?: string;
  fix?: string;
}

const ok = (title: string, detail?: string): CheckResult => ({ level: "ok", title, detail });
const warn = (title: string, fix: string, detail?: string): CheckResult => ({ level: "warn", title, fix, detail });
const fail = (title: string, fix: string, detail?: string): CheckResult => ({ level: "fail", title, fix, detail });
const info = (title: string, fix?: string): CheckResult => ({ level: "info", title, fix });

const PKG = "@attuye/autokit";

type PackageJson = { name?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> };

export function readJson<T>(path: string): T | undefined {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return undefined;
  }
}

function newestMtime(dir: string, ext: string): number {
  let newest = 0;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const s = statSync(full);
    if (s.isDirectory()) newest = Math.max(newest, newestMtime(full, ext));
    else if (full.endsWith(ext)) newest = Math.max(newest, s.mtimeMs);
  }
  return newest;
}

const age = (ms: number) => {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  return days === 0 ? "today" : `${days} day(s) ago`;
};

// ---------- Setup ----------

export function checkNode(): CheckResult {
  const v = process.versions.node;
  return Number(v.split(".")[0]) >= 20
    ? ok(`Node.js ${v}`)
    : fail(`Node.js ${v} is too old`, "Install Node.js 20 or newer");
}

export function checkInstall(cwd: string, pkg?: PackageJson): CheckResult[] {
  if (pkg?.name === PKG)
    return [info("Running inside the AutoKit repo itself", "Run doctor from a test project to check its setup")];

  const dir = join(cwd, "node_modules", "@attuye", "autokit");
  if (!existsSync(dir)) return [fail("AutoKit is not installed in this project", "npm i -D @attuye/autokit")];

  const results: CheckResult[] = [];
  const listed = { ...pkg?.dependencies, ...pkg?.devDependencies }[PKG];
  if (listed) results.push(ok("AutoKit installed", listed));
  else if (lstatSync(dir).isSymbolicLink()) {
    results.push(
      warn("AutoKit is linked with npm link", "npm i -D @attuye/autokit (the next npm install will remove the link)"),
    );
  } else {
    results.push(warn("AutoKit is in node_modules but not in package.json", "npm i -D @attuye/autokit"));
  }

  // Installed from a source folder: is dist/ older than src/?
  const source = realpathSync(dir);
  const src = join(source, "src");
  const dist = join(source, "dist");
  if (existsSync(src)) {
    if (!existsSync(dist)) results.push(fail("AutoKit has not been built", `npm run build in ${source}`));
    else if (newestMtime(src, ".ts") > newestMtime(dist, ".js"))
      results.push(warn("AutoKit's build is older than its source", `npm run build in ${source}`));
    else results.push(ok("AutoKit build is up to date"));
  }
  return results;
}

export function checkPlaywrightTest(cwd: string): CheckResult {
  const p = readJson<{ version: string }>(join(cwd, "node_modules", "@playwright", "test", "package.json"));
  return p
    ? ok(`@playwright/test ${p.version}`)
    : fail("@playwright/test is not installed", "npm i -D @playwright/test");
}

export async function checkChromium(): Promise<CheckResult> {
  try {
    const { chromium } = await import("playwright");
    return existsSync(chromium.executablePath())
      ? ok("Chromium installed for AutoKit")
      : fail("Chromium is not installed for AutoKit", "npx playwright install chromium");
  } catch (err) {
    return warn("Could not check Chromium", "npx playwright install chromium", (err as Error).message);
  }
}

// Without @types/node, editors underline process.env in playwright.config.ts and tests.
export function checkNodeTypes(cwd: string): CheckResult | undefined {
  const usesTs = existsSync(join(cwd, "tsconfig.json")) || existsSync(join(cwd, "playwright.config.ts"));
  if (!usesTs) return undefined;
  return existsSync(join(cwd, "node_modules", "@types", "node"))
    ? ok("@types/node installed")
    : warn(
        "@types/node is not installed",
        "npm i -D @types/node (editors show \"Cannot find name 'process'\" without it)",
      );
}

// ---------- Playwright config ----------

interface RetriesSetting {
  raw: string;
  ci?: number;
  local?: number;
}

// Reads retries from a Playwright config: a number, or the usual "process.env.CI ? 2 : 1".
// ci and local stay undefined for any other expression.
function readRetries(text: string): RetriesSetting | undefined {
  const raw = text.match(/retries\s*:\s*([^,\n}]+)/)?.[1]?.trim();
  if (!raw) return undefined;
  if (/^\d+$/.test(raw)) return { raw, ci: Number(raw), local: Number(raw) };
  const ternary = raw.match(/^(?:!!)?process\.env\.CI\s*\?\s*(\d+)\s*:\s*(\d+)$/);
  return ternary ? { raw, ci: Number(ternary[1]), local: Number(ternary[2]) } : { raw };
}

export const CONFIG_NAMES = [
  "playwright.config.ts",
  "playwright.config.js",
  "playwright.config.mjs",
  "playwright.config.cjs",
];

export function checkPlaywrightConfig(cwd: string): CheckResult[] {
  const file = CONFIG_NAMES.map((n) => join(cwd, n)).find(existsSync);
  if (!file) return [warn("No playwright.config found here", "Run doctor from your test project's root folder")];

  const text = readFileSync(file, "utf8");
  const results: CheckResult[] = [];

  results.push(
    /autokit\/reporter/.test(text)
      ? ok("AutoKit reporter is configured")
      : warn(
          "AutoKit reporter is not in playwright.config",
          'Add ["@attuye/autokit/reporter"] to reporter (needed for flaky, slow and heal)',
        ),
  );

  const retries = readRetries(text);
  const why = "so flaky tests can be told apart from broken ones";
  if (!retries) results.push(warn("No retries configured", `Set retries: 1, ${why}`));
  else if (retries.local === undefined)
    results.push(
      info(`retries comes from an expression: ${retries.raw}`, "Make sure it is at least 1 where you collect history"),
    );
  else if (retries.local === 0 && retries.ci === 0) results.push(warn("retries is 0", `Set retries: 1, ${why}`));
  else if (retries.local === 0)
    results.push(
      warn(
        `retries is 0 outside CI (${retries.raw})`,
        `Use process.env.CI ? ${retries.ci} : 1, ${why} on local runs too`,
      ),
    );
  else if (retries.ci === retries.local) results.push(ok(`retries: ${retries.local}`));
  else results.push(ok(`retries: ${retries.ci} in CI, ${retries.local} locally`));

  return results;
}

// ---------- Project files ----------

export function checkGitignore(cwd: string): CheckResult {
  const lines = existsSync(join(cwd, ".gitignore")) ? readFileSync(join(cwd, ".gitignore"), "utf8").split(/\r?\n/) : [];
  return lines.some((l) => /^\/?\.autokit\/?$/.test(l.trim()))
    ? ok(".autokit/ is in .gitignore")
    : fail(".autokit/ is not in .gitignore", "Add .autokit/ to .gitignore: it holds session cookies");
}

export async function checkUiConfig(cwd: string): Promise<{ result: CheckResult; authFiles: string[] }> {
  const file = join(cwd, "autokit.ui.json");
  if (!existsSync(file)) return { result: info("No autokit.ui.json", "Only needed for gen-ui"), authFiles: [] };
  try {
    const { loadUiConfig } = await import("../ui/config.js");
    const pages = await loadUiConfig(file);
    const authFiles = [...new Set(pages.flatMap((p) => (p.authFile ? [p.authFile] : [])))];
    return { result: ok(`autokit.ui.json: ${pages.length} page(s)`), authFiles };
  } catch (err) {
    return { result: fail("autokit.ui.json is invalid", (err as Error).message), authFiles: [] };
  }
}

type StorageState = { cookies?: { name: string; expires: number }[] };

export function checkSession(cwd: string, file: string, required: boolean): CheckResult {
  const rel = relative(cwd, file) || file;
  const login = "autokit login <your login page URL>";
  if (!existsSync(file)) {
    return required
      ? warn(`No session at ${rel}`, login)
      : info(`No session at ${rel}`, `Only needed for pages behind login: ${login}`);
  }

  const cookies = readJson<StorageState>(file)?.cookies ?? [];
  const savedAt = statSync(file).mtimeMs;
  const now = Date.now() / 1000;
  const persistent = cookies.filter((c) => c.expires > 0);

  if (!cookies.length) return warn(`Session ${rel} has no cookies`, login);
  if (persistent.length && persistent.every((c) => c.expires < now)) return fail(`Session ${rel} has expired`, login);
  if (!persistent.length && Date.now() - savedAt > 86_400_000) {
    return warn(
      `Session ${rel} is ${age(savedAt).replace(" ago", "")} old and uses browser-session cookies`,
      "If pages redirect to login, run autokit login again",
    );
  }
  return ok(`Session ${rel}`, `saved ${age(savedAt)}`);
}

export function checkHistory(cwd: string): CheckResult {
  const file = join(cwd, ".autokit", "runs.jsonl");
  if (!existsSync(file)) return info("No test history yet", "Run your tests once with the AutoKit reporter enabled");
  const lines = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
  const last = readJsonLine(lines[lines.length - 1]);
  const when = last?.startedAt ? new Date(last.startedAt).toLocaleString() : "unknown";
  return ok(`Test history: ${lines.length} run(s), latest ${when}`);
}

function readJsonLine(line?: string): { startedAt?: string } | undefined {
  try {
    return line ? JSON.parse(line) : undefined;
  } catch {
    return undefined;
  }
}

// ---------- Optional tools ----------

export async function checkOllama(): Promise<CheckResult> {
  const base = process.env.OLLAMA_URL ?? "http://localhost:11434";
  const model = process.env.AUTOKIT_MODEL ?? "qwen3:8b";
  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(2000) });
    const names = ((await res.json()) as { models?: { name: string }[] }).models?.map((m) => m.name) ?? [];
    return names.includes(model)
      ? ok(`Ollama running with ${model}`)
      : warn(
          `Ollama is running, but ${model} is not installed`,
          `ollama pull ${model}, or set AUTOKIT_MODEL to one of: ${names.join(", ") || "(none)"}`,
        );
  } catch {
    return info(`Ollama not reachable at ${base}`, "Only needed for --ai: start Ollama");
  }
}

export function checkK6(): CheckResult {
  try {
    const out = execSync("k6 version", { encoding: "utf8", stdio: "pipe" });
    const v = out.match(/v(\d+)\.\d+\.\d+/);
    return v && Number(v[1]) >= 1
      ? ok(`k6 ${v[0]}`)
      : warn(`k6 ${v?.[0] ?? "(unknown version)"} is too old for TypeScript scripts`, "Install k6 v1.0 or newer");
  } catch {
    return info("k6 not installed", "Only needed to run gen-k6 scripts: winget install k6 --source winget");
  }
}

export function checkAjv(cwd: string): CheckResult {
  const has = (name: string) => existsSync(join(cwd, "node_modules", name));
  return has("ajv") && has("ajv-formats")
    ? ok("ajv and ajv-formats installed")
    : info("ajv / ajv-formats not installed", "Only needed for gen-api tests: npm i -D ajv ajv-formats");
}

export function checkK6Types(cwd: string): CheckResult | undefined {
  if (!existsSync(join(cwd, "perf"))) return undefined; // no k6 scripts here
  return existsSync(join(cwd, "node_modules", "@types", "k6"))
    ? ok("@types/k6 installed")
    : info("@types/k6 not installed", "Editor autocomplete for perf/: npm i -D @types/k6");
}

// ---------- API base URLs ----------

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "test-results", "playwright-report", ".autokit"]);

function findFiles(dir: string, name: string, depth = 0): string[] {
  if (depth > 6 || !existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return SKIP_DIRS.has(entry.name) ? [] : findFiles(full, name, depth + 1);
    return entry.name === name ? [full] : [];
  });
}

// The variables in a .env file (cwd/.env unless a file is given); {} when there is none
export function readDotEnv(cwd: string, file = join(cwd, ".env")): Record<string, string> {
  if (!existsSync(file)) return {};
  const vars: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.]+)\s*=\s*(.*?)\s*$/);
    if (m) vars[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return vars;
}

// Every generated API client: is its base URL variable set, or will tests call the spec's server?
export function checkApiBaseUrls(cwd: string): CheckResult[] {
  const env: Record<string, string | undefined> = { ...readDotEnv(cwd), ...process.env };
  const results: CheckResult[] = [];

  for (const file of findFiles(cwd, "base.ts")) {
    const text = readFileSync(file, "utf8");
    const name = text.match(/const BASE_URL_ENV = "(\w+)";/)?.[1];
    const fallback = text.match(/const SPEC_BASE_URL = "([^"]*)";/)?.[1];
    if (!name) continue; // not an AutoKit client, or generated before this check existed

    const rel = relative(cwd, file);
    const value = env[name];
    if (value) {
      results.push(ok(`${name} → ${value}`, rel));
    } else {
      const local = /localhost|127\.0\.0\.1/.test(fallback ?? "");
      results.push(
        warn(
          `${name} is not set: API tests will call ${fallback || "(no URL)"}`,
          `Set ${name} in .env${local ? "" : " (the fallback is not a local server)"}`,
          rel,
        ),
      );
    }
  }
  return results;
}

export {};
