import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createModule } from "../../src/modules/platform/addModule.js";
import { createProduct } from "../../src/modules/platform/addProduct.js";
import { readPlatformConfig, writePlatformConfig } from "../../src/modules/platform/config.js";
import { platformChecks } from "../../src/modules/platform/doctor.js";
import { runDoctor } from "../../src/modules/doctor/doctor.js";
import { createPlatform } from "../../src/modules/platform/init.js";

const DIR = join("test", ".tmp", "platform-doctor");
const ENV_KEYS = ["QA_ENV_FILE", "SHOP_API_BASE_URL", "SHOP_WEB_BASE_URL"];
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

// "level title" for every result, so a test reads like doctor's output
const run = async () => (await platformChecks(DIR)).map((r) => `${r.level} ${r.title}`);

beforeEach(async () => {
  for (const key of ENV_KEYS) delete process.env[key];
  mkdirSync(DIR, { recursive: true });
  await createPlatform(DIR, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
  await createProduct(DIR, "shop");
  await createModule(DIR, { product: "shop", module: "checkout", team: "payments", teamGithub: "@acme/qa-pay" });
  writeFileSync(join(DIR, ".env"), "SHOP_API_BASE_URL=http://localhost:3000/api\nSHOP_WEB_BASE_URL=\n");
});
afterEach(() => {
  rmSync(DIR, { recursive: true, force: true });
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("platformChecks", () => {
  it("passes a platform made by init, add product and add module", async () => {
    expect(await run()).toEqual([
      "ok autokit.platform.json: 1 product(s), 1 module(s), 1 team(s)",
      "ok playwright.config.ts uses platformDefaults and platformProjects()",
      "ok Every product and module has its folder, and every folder is registered",
      "ok Every import follows the dependency rules",
      "ok .github/CODEOWNERS is up to date",
      "ok SHOP_API_BASE_URL → http://localhost:3000/api",
      "info SHOP_WEB_BASE_URL is not set: shop's UI tests are skipped",
    ]);
  });

  it("stops at a broken autokit.platform.json, listing its problems", async () => {
    writeFileSync(join(DIR, "autokit.platform.json"), '{ "scope": "acme" }');
    const results = await run();
    expect(results.every((r) => r.startsWith("fail autokit.platform.json: "))).toBe(true);
    expect(results.length).toBeGreaterThan(1);
  });

  it("finds missing folders and folders the config does not know", async () => {
    rmSync(join(DIR, "products", "shop", "modules", "checkout"), { recursive: true });
    mkdirSync(join(DIR, "products", "shop", "modules", "refunds"), { recursive: true });
    mkdirSync(join(DIR, "products", "admin"), { recursive: true });
    expect(await run()).toEqual(
      expect.arrayContaining([
        "fail products/shop/modules/checkout is missing",
        "warn products/admin is not in autokit.platform.json: its tests never run",
        "warn products/shop/modules/refunds is not in autokit.platform.json: its tests never run",
      ]),
    );
  });

  it("fails on an import that breaks the dependency rules", async () => {
    writeFileSync(
      join(DIR, "products", "shop", "modules", "checkout", "api", "admin.spec.ts"),
      'import { AdminApi } from "@acme-qa/admin";\n',
    );
    const result = (await platformChecks(DIR)).find((r) => r.title.includes("admin.spec.ts"));
    expect(result).toMatchObject({
      level: "fail",
      title: "products/shop/modules/checkout/api/admin.spec.ts:1 imports @acme-qa/admin",
      fix: "a module may only use @acme-qa/shop and the organization packages; move shared code to @acme-qa/shop",
    });
  });

  it("fails when CODEOWNERS is behind a hand edit of autokit.platform.json", async () => {
    const config = await readPlatformConfig(DIR);
    await writePlatformConfig(DIR, { ...config, owners: ["@acme/someone-else"] });
    expect(await run()).toContain("fail .github/CODEOWNERS does not match autokit.platform.json");
  });

  it("warns about a missing .env and unset variables, and reads QA_ENV_FILE when it is set", async () => {
    rmSync(join(DIR, ".env"));
    expect(await run()).toEqual(
      expect.arrayContaining([
        "warn No .env: tests only see variables set in the environment",
        "warn SHOP_API_BASE_URL is not set: shop's tests cannot load their config",
      ]),
    );

    writeFileSync(join(DIR, ".env.staging"), "SHOP_API_BASE_URL=https://staging.example.com/api\n");
    process.env.QA_ENV_FILE = ".env.staging";
    expect(await run()).toContain("ok SHOP_API_BASE_URL → https://staging.example.com/api");
  });
});

describe("runDoctor in a platform", () => {
  it("checks the platform from any folder inside it, with a Platform section", async () => {
    const sections = await runDoctor(join(DIR, "products", "shop"));
    expect(sections.map((s) => s.title)).toEqual(["Setup", "Platform", "Project files", "Optional tools"]);
    expect(sections[1].results).toEqual(await platformChecks(DIR));
  });

  it("runs only the platform checks with --platform", async () => {
    const sections = await runDoctor(join(DIR, "products"), { platformOnly: true });
    expect(sections.map((s) => s.title)).toEqual(["Platform"]);
  });

  it("explains --platform outside a platform", async () => {
    await expect(runDoctor(join(DIR, ".."), { platformOnly: true })).rejects.toThrow(
      "doctor --platform needs a QA platform",
    );
  });
});
