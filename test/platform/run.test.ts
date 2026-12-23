import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createModule } from "../../src/modules/platform/addModule.js";
import { createProduct } from "../../src/modules/platform/addProduct.js";
import { createPlatform } from "../../src/modules/platform/init.js";
import { changedFiles, runPlatform } from "../../src/modules/platform/run.js";

// A git repository with the platform in a subfolder, as when QA lives next to the app's code
const REPO = resolve("test", ".tmp", "run-repo");
const DIR = join(REPO, "qa");
const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: REPO, stdio: "pipe" });
const log = () => vi.mocked(console.log).mock.calls.map(([line]) => String(line));

beforeAll(async () => {
  rmSync(REPO, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  await createPlatform(DIR, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
  await createProduct(DIR, "shop");
  await createModule(DIR, { product: "shop", module: "checkout", team: "payments" });
  await createModule(DIR, { product: "shop", module: "search", team: "catalog" });
  writeFileSync(join(REPO, "app.ts"), "// the app's own code\n");
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("commit", "-qm", "base");
  git("checkout", "-qb", "feature");
});
afterAll(() => rmSync(REPO, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => { });
});

describe("changedFiles", () => {
  it("lists commits, edits and new files since the base, relative to the platform", () => {
    writeFileSync(join(DIR, "products/shop/modules/search/README.md"), "# committed\n");
    git("commit", "-qam", "a commit");
    writeFileSync(join(DIR, "products/shop/modules/checkout/README.md"), "# edited, not committed\n");
    writeFileSync(join(DIR, "products/shop/modules/checkout/new.spec.ts"), "// new, not added\n");
    writeFileSync(join(REPO, "app.ts"), "// outside the platform\n");

    expect(changedFiles(DIR, "main")).toEqual([
      "products/shop/modules/checkout/README.md",
      "products/shop/modules/checkout/new.spec.ts",
      "products/shop/modules/search/README.md",
    ]);
  });

  it("explains a base git does not know", () => {
    expect(() => changedFiles(DIR, "origin/nope")).toThrow('Cannot compare with "origin/nope"');
  });
});

describe("runPlatform --list", () => {
  it("lists the modules a filter selects, and runs nothing", async () => {
    expect(await runPlatform({ cwd: DIR, teams: ["catalog"], list: true })).toBe(0);
    expect(log()).toEqual(["Running 1 module(s): shop-search"]);
  });

  it("lists the modules the changes affect", async () => {
    expect(await runPlatform({ cwd: join(DIR, "products"), affected: true, base: "main", list: true })).toBe(0);
    expect(log()).toEqual(["3 file(s) changed since main", "Running 2 module(s): shop-checkout, shop-search"]);
  });

  it("combines --affected with a filter, and passes when nothing is left", async () => {
    expect(await runPlatform({ cwd: DIR, affected: true, base: "HEAD", teams: ["payments"], list: true })).toBe(0);
    expect(log().at(-1)).toBe("Running 1 module(s): shop-checkout");

    git("stash", "-u", "-q"); // only the committed change to search is left
    expect(await runPlatform({ cwd: DIR, affected: true, base: "main", teams: ["payments"] })).toBe(0);
    expect(log().at(-1)).toBe("Nothing to run: no change affects a selected module");
    git("stash", "pop", "-q");
  });

  it("explains a platform whose packages are not installed yet", async () => {
    // Outside AutoKit's folder, so Node cannot find AutoKit's own @playwright/test by walking up
    const fresh = mkdtempSync(join(tmpdir(), "autokit-run-"));
    try {
      await createPlatform(fresh, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
      await createProduct(fresh, "shop");
      await createModule(fresh, { product: "shop", module: "checkout" });
      await expect(runPlatform({ cwd: fresh })).rejects.toThrow(
        '@playwright/test is not installed in this platform. Run "npm install"',
      );
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }
  });

  it("stops on a team the platform does not have", async () => {
    await expect(runPlatform({ cwd: DIR, teams: ["pay"] })).rejects.toThrow('No team "pay"');
  });
});
