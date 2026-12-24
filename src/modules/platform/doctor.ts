import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { type CheckResult, readDotEnv } from "../doctor/checks.js";
import { PLATFORM_CONFIG, PlatformConfigError, type PlatformConfig, readPlatformConfig } from "./config.js";
import { findImportViolations } from "./imports.js";
import { envPrefix } from "./naming.js";
import { CODEOWNERS_FILE, describeChanges, syncPlatform } from "./sync.js";

const ok = (title: string, detail?: string): CheckResult => ({ level: "ok", title, detail });
const warn = (title: string, fix: string, detail?: string): CheckResult => ({ level: "warn", title, fix, detail });
const fail = (title: string, fix: string, detail?: string): CheckResult => ({ level: "fail", title, fix, detail });
const info = (title: string, fix?: string): CheckResult => ({ level: "info", title, fix });

const folders = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
    : [];

// The root config from init: platformDefaults brings the AutoKit reporter and retries, platformProjects() the modules
function checkPlaywrightConfig(root: string): CheckResult {
  const file = join(root, "playwright.config.ts");
  if (!existsSync(file)) {
    return fail("playwright.config.ts is missing", "Restore it from git: init --platform wrote it");
  }
  const text = readFileSync(file, "utf8");
  if (!text.includes("platformProjects(")) {
    return warn(
      "playwright.config.ts does not use platformProjects(): modules added later will not run",
      "Set projects: platformProjects(), imported from the qa-playwright package",
    );
  }
  if (!text.includes("platformDefaults")) {
    return warn(
      "playwright.config.ts does not use platformDefaults: no AutoKit reporter or retries",
      "Spread ...platformDefaults into defineConfig, imported from the qa-playwright package",
    );
  }
  return ok("playwright.config.ts uses platformDefaults and platformProjects()");
}

// Every product and module in the config has its folder, and every folder is in the config
function checkFolders(root: string, config: PlatformConfig): CheckResult[] {
  const results: CheckResult[] = [];
  for (const [product, { modules }] of Object.entries(config.products)) {
    if (!existsSync(join(root, "products", product, "shared", "package.json"))) {
      results.push(
        fail(
          `products/${product}/shared is missing`,
          `Restore it from git, or remove "${product}" from ${PLATFORM_CONFIG}`,
        ),
      );
    }
    for (const module of Object.keys(modules)) {
      if (!existsSync(join(root, "products", product, "modules", module))) {
        results.push(
          fail(
            `products/${product}/modules/${module} is missing`,
            `Restore it from git, or remove "${module}" from products.${product}.modules in ${PLATFORM_CONFIG}`,
          ),
        );
      }
    }
  }

  // A folder the config does not know never runs: platformProjects() has no Playwright project for it
  for (const product of folders(join(root, "products"))) {
    if (!config.products[product]) {
      results.push(
        warn(
          `products/${product} is not in ${PLATFORM_CONFIG}: its tests never run`,
          `Add "${product}" to "products" in ${PLATFORM_CONFIG}, or delete the folder`,
        ),
      );
      continue;
    }
    for (const module of folders(join(root, "products", product, "modules"))) {
      if (!config.products[product].modules[module]) {
        results.push(
          warn(
            `products/${product}/modules/${module} is not in ${PLATFORM_CONFIG}: its tests never run`,
            `Add "${module}" to products.${product}.modules in ${PLATFORM_CONFIG}, or delete the folder`,
          ),
        );
      }
    }
  }
  return results.length ? results : [ok("Every product and module has its folder, and every folder is registered")];
}

function checkImports(root: string, config: PlatformConfig): CheckResult[] {
  const violations = findImportViolations(root, config);
  if (!violations.length) return [ok("Every import follows the dependency rules")];
  return violations.map((v) => fail(`${v.file}:${v.line} imports ${v.specifier}`, v.problem));
}

async function checkCodeowners(root: string): Promise<CheckResult> {
  const result = await syncPlatform(root, { write: false });
  switch (result.codeowners) {
    case "unchanged":
      return ok(`${CODEOWNERS_FILE} is up to date`);
    case "created":
      return fail(`${CODEOWNERS_FILE} is missing`, "npx autokit sync");
    case "foreign":
      return warn(
        `${CODEOWNERS_FILE} was not written by AutoKit, so it does not follow ${PLATFORM_CONFIG}`,
        `Put its owners in ${PLATFORM_CONFIG} (owners, teams), then run "npx autokit sync --force"`,
      );
    case "updated": {
      const changes = describeChanges(result.current ?? "", result.expected);
      return fail(
        `${CODEOWNERS_FILE} does not match ${PLATFORM_CONFIG}`,
        "npx autokit sync, then commit the file",
        `${changes.length} rule(s) differ`,
      );
    }
  }
}

// Each product's variables, from the same .env file the tests read (QA_ENV_FILE, or .env) and the environment
function checkProductEnv(root: string, config: PlatformConfig): CheckResult[] {
  const file = resolve(root, process.env.QA_ENV_FILE ?? ".env");
  const name = relative(root, file) || file;
  const env: Record<string, string | undefined> = { ...readDotEnv(root, file), ...process.env };
  const results: CheckResult[] = [];
  if (!existsSync(file)) {
    results.push(
      warn(
        `No ${name}: tests only see variables set in the environment`,
        "Copy .env.example to .env and fill it in (cmd: copy .env.example .env · PowerShell: Copy-Item .env.example .env)",
      ),
    );
  }

  for (const product of Object.keys(config.products)) {
    const prefix = envPrefix(product);
    const api = `${prefix}_API_BASE_URL`;
    const web = `${prefix}_WEB_BASE_URL`;
    if (env[api]) results.push(ok(`${api} → ${env[api]}`));
    else results.push(warn(`${api} is not set: ${product}'s tests cannot load their config`, `Set ${api} in ${name}`));
    if (!env[web]) results.push(info(`${web} is not set: ${product}'s UI tests are skipped`, `Set ${web} to run them`));
  }
  return results;
}

// All platform checks. A broken autokit.platform.json stops here: the other checks need it.
export async function platformChecks(root: string): Promise<CheckResult[]> {
  let config: PlatformConfig;
  try {
    config = await readPlatformConfig(root);
  } catch (err) {
    if (!(err instanceof PlatformConfigError)) throw err;
    return err.problems.map((problem) => fail(`${PLATFORM_CONFIG}: ${problem}`, `Fix ${PLATFORM_CONFIG}`));
  }

  const modules = Object.values(config.products).reduce((n, p) => n + Object.keys(p.modules).length, 0);
  return [
    ok(
      `${PLATFORM_CONFIG}: ${Object.keys(config.products).length} product(s), ${modules} module(s), ${Object.keys(config.teams).length} team(s)`,
    ),
    checkPlaywrightConfig(root),
    ...checkFolders(root, config),
    ...checkImports(root, config),
    await checkCodeowners(root),
    ...checkProductEnv(root, config),
  ];
}
