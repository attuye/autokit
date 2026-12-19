// Installs the packed tarball in an empty project and checks that the CLI and the reporter work there,
// then creates a QA platform with it and runs a test in that platform.
// Catches what unit tests can't: missing files, wrong bin or exports paths, a CLI that doesn't start.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { name, version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const COMMANDS = [
  "init",
  "doctor",
  "login",
  "ping-ai",
  "gen-po",
  "crawl",
  "gen-ui",
  "gen-api",
  "gen-k6",
  "perf",
  "flaky",
  "slow",
  "analyze",
  "heal",
  "report",
];

// The test doesn't open a browser, so skip downloading one
const env = { ...process.env, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD: "1" };

function run(cmd, cwd) {
  console.log(`$ ${cmd}`);
  try {
    return execSync(cmd, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  } catch (err) {
    if (err.stdout) console.log(err.stdout);
    throw new Error(`Failed: ${cmd}`);
  }
}

function check(ok, message) {
  if (!ok) throw new Error(message);
  console.log(`✔ ${message}`);
}

const dir = mkdtempSync(join(tmpdir(), "autokit-smoke-"));
try {
  // 1. Pack exactly what "npm publish" would publish (prepack builds first)
  const tarball = run(`npm pack --pack-destination "${dir}"`, root).trim().split(/\r?\n/).pop();

  // 2. Install it in a brand-new project
  const project = join(dir, "project");
  mkdirSync(join(project, "tests"), { recursive: true });
  writeFileSync(join(project, "package.json"), JSON.stringify({ name: "smoke", private: true, type: "module" }));
  run(`npm install --no-audit --no-fund -D "${join(dir, tarball)}" @playwright/test`, project);

  // 3. The CLI starts and lists every command
  const help = run("npx autokit --help", project);
  const missing = COMMANDS.filter((c) => !help.includes(c));
  check(
    missing.length === 0,
    `CLI lists all ${COMMANDS.length} commands${missing.length ? ` (missing: ${missing.join(", ")})` : ""}`,
  );
  check(run("npx autokit --version", project).trim() === version, `CLI reports version ${version}`);

  // 3b. The platform templates are inside the package (published as dist/templates/)
  const installed = join(project, "node_modules", ...name.split("/"));
  check(existsSync(join(installed, "dist", "templates", "platform", "README.md")), "platform templates are packaged");

  // 4. The reporter loads through the package export and records a run
  writeFileSync(
    join(project, "playwright.config.js"),
    `export default { testDir: "tests", reporter: [["list"], ["${name}/reporter"]] };\n`,
  );
  writeFileSync(
    join(project, "tests", "smoke.spec.js"),
    `import { test, expect } from "@playwright/test";\ntest("works", () => { expect(1 + 1).toBe(2); });\n`,
  );
  run("npx playwright test", project);
  check(existsSync(join(project, ".autokit", "runs.jsonl")), "reporter recorded the run");

  // 5. The report renders from that run
  run("npx autokit report", project);
  check(existsSync(join(project, ".autokit", "report.html")), "report was created");

  // 6. init --platform creates a QA monorepo that installs with npm workspaces, type-checks and runs tests
  const platform = join(dir, "platform");
  mkdirSync(platform);
  run(
    `node "${join(installed, "dist", "cli", "index.js")}" init --platform --yes --scope @smoke-qa --owners @smoke`,
    platform,
  );
  // Use the packed AutoKit: during a release this version is not on npm yet
  const platformPkg = JSON.parse(readFileSync(join(platform, "package.json"), "utf8"));
  platformPkg.devDependencies[name] = `file:${join(dir, tarball)}`;
  writeFileSync(join(platform, "package.json"), JSON.stringify(platformPkg, null, 2));
  run("npm install --no-audit --no-fund", platform);
  check(
    existsSync(join(platform, "node_modules", "@smoke-qa", "qa-playwright", "package.json")),
    "workspace packages are linked",
  );
  run("npx tsc --noEmit", platform);
  check(true, "platform type-checks");

  // One module with one test, as "autokit add module" will create (milestone 3); playwright.config.ts
  // reads the module from autokit.platform.json
  const platformFile = join(platform, "autokit.platform.json");
  const platformConfig = JSON.parse(readFileSync(platformFile, "utf8"));
  platformConfig.products.demo = { layout: "single-api", modules: { smoke: {} } };
  writeFileSync(platformFile, JSON.stringify(platformConfig, null, 2));
  mkdirSync(join(platform, "products", "demo", "modules", "smoke"), { recursive: true });
  writeFileSync(
    join(platform, "products", "demo", "modules", "smoke", "packages.spec.ts"),
    [
      `import { uniqueEmail } from "@smoke-qa/qa-data";`,
      `import { baseTest as test, expect } from "@smoke-qa/qa-playwright";`,
      `test("organization packages load", () => { expect(uniqueEmail()).toContain("@example.com"); });`,
      ``,
    ].join("\n"),
  );
  run("npx playwright test", platform);
  check(existsSync(join(platform, ".autokit", "runs.jsonl")), "platform test ran and AutoKit recorded it");
  console.log(`\n✔ ${name}@${version}: package smoke test passed`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
