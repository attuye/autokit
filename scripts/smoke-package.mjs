// Installs the packed tarball in an empty project and checks that the CLI and the reporter work there,
// then creates a QA platform with it and runs a test in that platform.
// Catches what unit tests can't: missing files, wrong bin or exports paths, a CLI that doesn't start.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, copyFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { name, version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const COMMANDS = [
  "init",
  "add",
  "sync",
  "run",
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
  check(
    existsSync(join(installed, "dist", "templates", "platform", "README.md")) &&
      existsSync(join(installed, "dist", "templates", "platform", "root", "dot.github", "workflows", "qa.yml")),
    "platform templates are packaged, the CI workflow too",
  );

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

  // 6. init --platform, add product and add module create a QA monorepo that installs with npm workspaces,
  // type-checks and runs tests
  const platform = join(dir, "platform");
  mkdirSync(platform);
  const autokit = `node "${join(installed, "dist", "cli", "index.js")}"`;
  run(`${autokit} init --platform --yes --scope @smoke-qa --owners @smoke`, platform);
  run(`${autokit} add product demo`, platform);
  run(`${autokit} add module smoke --yes --team core --team-github @smoke/core`, join(platform, "products"));
  const platformConfig = JSON.parse(readFileSync(join(platform, "autokit.platform.json"), "utf8"));
  check(
    platformConfig.products.demo?.modules.smoke?.team === "core" &&
      existsSync(join(platform, "products", "demo", "modules", "smoke", "api", "smoke.example.spec.ts")),
    "add product and add module created the product, the module and its team",
  );
  check(
    readFileSync(join(platform, ".github", "CODEOWNERS"), "utf8").includes(
      "/products/demo/modules/smoke/  @smoke/core",
    ),
    "CODEOWNERS gives the module to its team",
  );
  run(`${autokit} sync --check`, platform);
  check(true, "sync --check passes after the add commands");

  // doctor --platform passes, and fails on an import across products (the design doc's acceptance test)
  run(`${autokit} doctor --platform`, platform);
  check(true, "doctor --platform passes");
  const cross = join(platform, "products", "demo", "modules", "smoke", "api", "cross.spec.ts");
  writeFileSync(cross, 'import { OtherApi } from "@smoke-qa/other";\n');
  let doctorOutput = "";
  try {
    execSync(`${autokit} doctor --platform`, { cwd: platform, env, encoding: "utf8", stdio: "pipe" });
  } catch (err) {
    doctorOutput = err.stdout ?? "";
  }
  rmSync(cross);
  check(
    doctorOutput.includes("cross.spec.ts:1 imports @smoke-qa/other"),
    "doctor --platform fails on an import across products",
  );

  // Use the packed AutoKit: during a release this version is not on npm yet
  const platformPkg = JSON.parse(readFileSync(join(platform, "package.json"), "utf8"));
  platformPkg.devDependencies[name] = `file:${join(dir, tarball)}`;
  writeFileSync(join(platform, "package.json"), JSON.stringify(platformPkg, null, 2));
  run("npm install --no-audit --no-fund", platform);
  check(
    ["qa-playwright", "demo"].every((pkg) =>
      existsSync(join(platform, "node_modules", "@smoke-qa", pkg, "package.json")),
    ),
    "workspace packages are linked, the product's too",
  );
  run("npx tsc --noEmit", platform);
  check(true, "platform type-checks, with the product and module templates");

  // .env copied from .env.example as the next steps say, and one test that loads the organization packages and
  // the product's config. Only this file runs: the example specs need a running app and a browser.
  copyFileSync(join(platform, ".env.example"), join(platform, ".env"));
  writeFileSync(
    join(platform, "products", "demo", "modules", "smoke", "packages.spec.ts"),
    [
      `import { uniqueEmail } from "@smoke-qa/qa-data";`,
      `import { expect, loadDemoConfig, test } from "@smoke-qa/demo";`,
      `test("organization and product packages load", () => {`,
      `  expect(uniqueEmail()).toContain("@example.com");`,
      `  expect(loadDemoConfig().services.default.baseUrl).toBe("http://localhost:3000/api");`,
      `});`,
      ``,
    ].join("\n"),
  );
  // autokit run picks the project from --team and passes the file filter after -- on to Playwright
  run(`${autokit} run --team core -- packages.spec.ts`, platform);
  const platformRuns = readFileSync(join(platform, ".autokit", "runs.jsonl"), "utf8")
    .trim()
    .split("\n");
  const recorded = JSON.parse(platformRuns.at(-1)).tests[0];
  check(
    recorded?.product === "demo" && recorded.module === "smoke" && recorded.team === "core",
    "platform test ran and AutoKit recorded its product, module and team",
  );
  console.log(`\n✔ ${name}@${version}: package smoke test passed`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
