import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { templatesDir } from "../../src/core/templates.js";
import { addModule, addProduct, readPlatformConfig, writePlatformConfig } from "../../src/modules/platform/config.js";
import { applyReplacements, copyTemplate, type CopyResult } from "../../src/modules/platform/copyTemplate.js";
import { createPlatform } from "../../src/modules/platform/init.js";
import { productReplacements } from "../../src/modules/platform/naming.js";
import { typecheckProject } from "./typecheck.js";
import { linkWorkspaces, ORG_PACKAGES } from "./workspace.js";

// A platform with one product made from the product template, as "autokit add product my-shop" will do
const DIR = resolve("test", ".tmp", "product-e2e");
const SCOPE = "@e2e-shop";
const replacements = { "@scope": SCOPE, ...productReplacements("my-shop") };
let copied: CopyResult;

beforeAll(async () => {
  rmSync(DIR, { recursive: true, force: true });
  mkdirSync(DIR, { recursive: true });
  await createPlatform(DIR, { scope: SCOPE, owners: ["@e2e"] });
  copied = await copyTemplate(
    join(templatesDir(), "platform", "product"),
    join(DIR, "products", "my-shop"),
    replacements,
  );
  linkWorkspaces(DIR, SCOPE, { ...ORG_PACKAGES, "my-shop": "products/my-shop/shared" });
  await writePlatformConfig(
    DIR,
    addModule(addProduct(await readPlatformConfig(DIR), "my-shop"), "my-shop", "checkout"),
  );

  const config = join(DIR, "playwright.config.ts");
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace(`...platformDefaults,`, `...platformDefaults,\n  reporter: [["json"]],`),
  );
  mkdirSync(join(DIR, "products", "my-shop", "modules", "checkout"), { recursive: true });
  writeFileSync(
    join(DIR, "products", "my-shop", "modules", "checkout", "fixtures.spec.ts"),
    [
      `import { HealthClient, loadMyShopConfig, test, expect } from "${SCOPE}/my-shop";`,
      ``,
      `test("the api fixture builds my-shop's clients from MY_SHOP_API_BASE_URL", async ({ api }) => {`,
      `  expect(api.health).toBeInstanceOf(HealthClient);`,
      `  expect(loadMyShopConfig().services.default.baseUrl).toBe("http://localhost:3999/api");`,
      `  expect(loadMyShopConfig().admin).toBeUndefined();`,
      `});`,
      ``,
      `test("a session explains that login() is still to be written", async ({ api }) => {`,
      `  const session = api.session({ email: "qa@example.com", password: "x" });`,
      `  await expect(session.getToken()).rejects.toThrow("MyShopSession.login() is not written yet");`,
      `});`,
      ``,
    ].join("\n"),
  );
});
afterAll(() => rmSync(DIR, { recursive: true, force: true }));

describe("the product template", () => {
  it("becomes a package named after the product, with no placeholder left", () => {
    expect(JSON.parse(readFileSync(join(DIR, "products", "my-shop", "shared", "package.json"), "utf8")).name).toBe(
      `${SCOPE}/my-shop`,
    );
    for (const file of copied.created) {
      expect(readFileSync(join(DIR, "products", "my-shop", file), "utf8"), file).not.toMatch(/__\w+__|@scope/);
    }
  });

  it("gives the product's .env.example block with its own prefix", () => {
    const block = applyReplacements(
      readFileSync(join(templatesDir(), "platform", "product.env"), "utf8"),
      replacements,
    );
    expect(block).toContain("# my-shop\nMY_SHOP_API_BASE_URL=http://localhost:3000/api\nMY_SHOP_WEB_BASE_URL=");
  });

  it("type-checks inside the platform", () => {
    expect(typecheckProject(join(DIR, "tsconfig.json"))).toEqual([]);
  }, 60_000);

  it("gives module tests working fixtures", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, CI: "", MY_SHOP_API_BASE_URL: "http://localhost:3999/api/" };
    delete env.MY_SHOP_ADMIN_EMAIL;
    let out: string;
    try {
      out = execSync("npx playwright test", { cwd: DIR, env, encoding: "utf8", stdio: "pipe" });
    } catch (err) {
      out = (err as { stdout: string }).stdout;
    }
    const report = JSON.parse(out) as { stats: { expected: number; unexpected: number } };
    expect(report.stats).toMatchObject({ expected: 2, unexpected: 0 });
  }, 120_000);
});
