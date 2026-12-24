import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { envPrefix } from "../../src/modules/platform/naming.js";
import {
  defineModuleProject,
  formatViolations,
  platformProjects,
  type A11yViolation,
} from "../../templates/platform/packages/qa-playwright/src/index.ts";
const DIR = resolve("test", ".tmp", "qa-playwright");
const PACKAGES = resolve("templates", "platform", "packages").replaceAll("\\", "/");
const write = (path: string, content: string) => {
  mkdirSync(join(DIR, path, ".."), { recursive: true });
  writeFileSync(join(DIR, path), content);
};

describe("qa-playwright template: defineModuleProject", () => {
  beforeAll(() => mkdirSync(DIR, { recursive: true }));
  afterAll(() => rmSync(DIR, { recursive: true, force: true }));

  it("names the project, points at the module folder and records product, module and team", () => {
    const project = defineModuleProject({
      product: "shop",
      module: "order",
      team: "team-a",
      baseURL: "http://localhost:3000",
      root: DIR,
    });
    expect(project).toEqual({
      name: "shop-order",
      testDir: join(DIR, "products", "shop", "modules", "order"),
      use: { baseURL: "http://localhost:3000" },
      metadata: { product: "shop", module: "order", team: "team-a" },
    });
  });

  it("applies the module's own module.json", () => {
    write("products/shop/modules/auth/module.json", JSON.stringify({ timeout: 60000, use: { locale: "de-DE" } }));
    const project = defineModuleProject({ product: "shop", module: "auth", baseURL: "http://x", root: DIR });
    expect(project.timeout).toBe(60000);
    expect(project.use).toEqual({ baseURL: "http://x", locale: "de-DE" });
  });

  it("rejects settings a module may not change, and broken JSON", () => {
    write("products/shop/modules/bad/module.json", JSON.stringify({ testDir: "elsewhere" }));
    expect(() => defineModuleProject({ product: "shop", module: "bad", root: DIR })).toThrow(
      /unknown setting\(s\) testDir\. Allowed: timeout, retries, use/,
    );
    write("products/shop/modules/broken/module.json", "{ timeout: ");
    expect(() => defineModuleProject({ product: "shop", module: "broken", root: DIR })).toThrow(/is not valid JSON/);
  });
});

describe("qa-playwright template: platformProjects", () => {
  beforeAll(() => mkdirSync(DIR, { recursive: true }));
  afterAll(() => {
    rmSync(DIR, { recursive: true, force: true });
    delete process.env.MY_SHOP_WEB_BASE_URL;
  });

  it("makes one project per module, sorted, with the team and the product's web address", () => {
    write(
      "autokit.platform.json",
      JSON.stringify({
        products: {
          "my-shop": { layout: "single-api", modules: { order: { team: "team-a" }, auth: {} } },
          admin: { layout: "single-api", modules: { users: { team: "team-b" } } },
        },
      }),
    );
    // The variable name AutoKit writes to .env.example must be the one platformProjects reads
    write(".env", `${envPrefix("my-shop")}_WEB_BASE_URL=http://localhost:3000\n`);

    const projects = platformProjects({ root: DIR });
    expect(projects.map((p) => p.name)).toEqual(["admin-users", "my-shop-auth", "my-shop-order"]);
    expect(projects[2].use).toEqual({ baseURL: "http://localhost:3000" });
    expect(projects[2].metadata).toEqual({ product: "my-shop", module: "order", team: "team-a" });
    expect(projects[0].use).toEqual({}); // no ADMIN_WEB_BASE_URL: tests use full URLs or set it later
  });

  it("is empty for a new platform, and explains a missing or broken file", () => {
    write("autokit.platform.json", JSON.stringify({ products: {} }));
    expect(platformProjects({ root: DIR })).toEqual([]);
    write("autokit.platform.json", "{ products: ");
    expect(() => platformProjects({ root: DIR })).toThrow(/is not valid JSON/);
    expect(() => platformProjects({ root: join(DIR, "nowhere") })).toThrow(/No autokit\.platform\.json/);
  });
});

describe("qa-playwright template: formatViolations", () => {
  it("shows impact, rule, help link and at most five elements", () => {
    const node = (i: number) => ({ target: [`#el${i}`], failureSummary: "Fix this:\n  add a label" });
    const violation = {
      id: "label",
      impact: "critical",
      help: "Form elements must have labels",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.10/label",
      nodes: [1, 2, 3, 4, 5, 6].map(node),
    } as unknown as A11yViolation;
    const text = formatViolations([violation]);
    expect(text).toContain("[critical] label: Form elements must have labels");
    expect(text).toContain("    - #el1: Fix this:   add a label");
    expect(text).not.toContain("#el6");
    expect(text).toContain("... and 1 more");
  });
});

// Runs real Playwright on a tiny platform: one product, one module, tests that use baseTest.
// No browser is needed: these fixtures work without opening a page.
describe("qa-playwright template: baseTest in a Playwright run", () => {
  let results: {
    title: string;
    status: string;
    error?: string;
    annotations: { type: string; description?: string }[];
  }[];

  beforeAll(() => {
    rmSync(DIR, { recursive: true, force: true });
    write("package.json", JSON.stringify({ type: "module" }));
    // In a platform repo npm workspaces resolve @scope/...; Playwright honours tsconfig paths, so use those here
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { moduleResolution: "Bundler", paths: { "@scope/*": [`${PACKAGES}/*/src/index.ts`] } },
      }),
    );
    write(
      "playwright.config.ts",
      [
        `import { defineConfig } from "@playwright/test";`,
        `import { defineModuleProject } from "@scope/qa-playwright";`,
        `export default defineConfig({`,
        `  reporter: [["json", { outputFile: "results.json" }]],`,
        `  projects: [defineModuleProject({ product: "shop", module: "order", team: "team-a" })],`,
        `});`,
      ].join("\n"),
    );
    write("products/shop/modules/order/module.json", JSON.stringify({ timeout: 12345 }));
    write(
      "products/shop/modules/order/base.spec.ts",
      [
        `import { baseTest as test, expect } from "@scope/qa-playwright";`,
        `import { faker } from "@scope/qa-data";`,
        ``,
        `test("uses the seed from DATA_SEED and the module settings", async ({ dataSeed }) => {`,
        `  expect(dataSeed).toBe(7);`,
        `  expect(test.info().timeout).toBe(12345);`,
        `  expect(test.info().project.metadata.team).toBe("team-a");`,
        `  expect(faker.number.int(1_000_000)).toBeGreaterThanOrEqual(0);`,
        `});`,
        ``,
        `test("fails when the page threw an error", async ({ pageErrorLog }) => {`,
        `  pageErrorLog.push("http://app/: TypeError: x is undefined");`,
        `});`,
        ``,
        `test.describe(() => {`,
        `  test.use({ allowPageErrors: true });`,
        `  test("passes with allowPageErrors", async ({ pageErrorLog }) => {`,
        `    pageErrorLog.push("http://app/: known third-party error");`,
        `  });`,
        `});`,
      ].join("\n"),
    );

    try {
      execSync("npx playwright test", { cwd: DIR, env: { ...process.env, DATA_SEED: "7", CI: "" }, stdio: "pipe" });
    } catch {
      // one test is meant to fail; the results file says which
    }
    type Spec = {
      title: string;
      tests: { annotations: never[]; results: { status: string; error?: { message: string } }[] }[];
    };
    type Suite = { specs?: Spec[]; suites?: Suite[] };
    const report = JSON.parse(readFileSync(join(DIR, "results.json"), "utf8")) as { suites: Suite[] };
    const specs = (s: Suite): Spec[] => [...(s.specs ?? []), ...(s.suites ?? []).flatMap(specs)];
    results = report.suites.flatMap(specs).map((spec) => ({
      title: spec.title,
      status: spec.tests[0].results.at(-1)!.status,
      error: spec.tests[0].results.at(-1)!.error?.message,
      annotations: spec.tests[0].annotations,
    }));
  }, 120_000);

  afterAll(() => rmSync(DIR, { recursive: true, force: true }));

  const result = (title: string) => results.find((r) => r.title === title)!;

  it("seeds data from DATA_SEED and records the seed on each test", () => {
    const seeded = result("uses the seed from DATA_SEED and the module settings");
    expect(seeded.status).toBe("passed");
    expect(seeded.annotations).toContainEqual({ type: "data-seed", description: "7" });
  });

  it("adds product, module and team as annotations, in reporting-labs' names", () => {
    const annotations = result("uses the seed from DATA_SEED and the module settings").annotations;
    expect(annotations).toEqual(
      expect.arrayContaining([
        { type: "component", description: "shop" },
        { type: "feature", description: "order" },
        { type: "team", description: "team-a" },
      ]),
    );
  });

  it("fails a test whose page threw, naming the error", () => {
    const failed = result("fails when the page threw an error");
    expect(failed.status).toBe("failed");
    expect(failed.error).toContain("Uncaught errors in the page:\nhttp://app/: TypeError: x is undefined");
  });

  it("lets a test opt out with allowPageErrors", () => {
    expect(result("passes with allowPageErrors").status).toBe("passed");
  });
});
