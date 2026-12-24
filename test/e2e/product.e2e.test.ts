import { exec } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type AddModuleResult, createModule } from "../../src/modules/platform/addModule.js";
import { type AddProductResult, createProduct } from "../../src/modules/platform/addProduct.js";
// import { addModule, readPlatformConfig, writePlatformConfig } from "../../src/modules/platform/config.js";
// import { copyTemplate, type CopyResult } from "../../src/modules/platform/copyTemplate.js";
import { createPlatform } from "../../src/modules/platform/init.js";
// import { moduleReplacements, productReplacements } from "../../src/modules/platform/naming.js";
import { typecheckProject } from "./typecheck.js";
import { linkWorkspaces, ORG_PACKAGES } from "./workspace.js";
import { prefault } from "zod";

// A platform built as "autokit add product my-shop" and "autokit add module checkout --product my-shop
// --team payments" build it. A tiny local API stands in for my-shop's backend.

// Windows may hold files for a moment after Playwright exits (antivirus, indexer): retry instead of failing
const RM = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };
const DIR = resolve("test", ".tmp", "product-e2e");
const SCOPE = "@e2e-shop";
// const replacements = { "@scope": SCOPE, ...productReplacements("my-shop") };
// let copied: CopyResult;
let product: AddProductResult;
let checkout: AddModuleResult;
let api: Server;
let apiUrl: string;

beforeAll(async () => {
  api = createServer((req, res) => res.writeHead(req.url === "/api/health" ? 200 : 404).end());
  await new Promise<void>((r) => api.listen(0, "127.0.0.1", r));
  apiUrl = `http://127.0.0.1:${(api.address() as AddressInfo).port}/api`;

  rmSync(DIR, RM);
  mkdirSync(DIR, { recursive: true });
  await createPlatform(DIR, { scope: SCOPE, owners: ["@e2e"] });
  product = await createProduct(DIR, "my-shop");
  // copied = await copyTemplate(
  //     join(templatesDir(), "platform", "product"),
  //     join(DIR, "products", "my-shop"),
  //     replacements,
  // );
  checkout = await createModule(DIR, { product: "my-shop", module: "checkout", team: "payments" });
  linkWorkspaces(DIR, SCOPE, { ...ORG_PACKAGES, "my-shop": "products/my-shop/shared" });

  const config = join(DIR, "playwright.config.ts");
  writeFileSync(
    config,
    readFileSync(config, "utf8").replace(`...platformDefaults,`, `...platformDefaults,\n  reporter: [["json"]],`),
  );
  writeFileSync(
    join(DIR, "products", "my-shop", "modules", "checkout", "fixtures.spec.ts"),
    [
      `import { HealthClient, loadMyShopConfig, test, expect } from "${SCOPE}/my-shop";`,
      ``,
      `test("the api fixture builds my-shop's clients from MY_SHOP_API_BASE_URL", async ({ api }) => {`,
      `  expect(api.health).toBeInstanceOf(HealthClient);`,
      `  expect(loadMyShopConfig().services.default.baseUrl).toBe("${apiUrl}");`,
      `  expect(loadMyShopConfig().admin).toBeUndefined();`,
      `});`,
      ``,
      `test("a session explains that login() is still to be written", async ({ api }) => {`,
      `  const session = api.session({ email: "qa@example.com", password: "x" });`,
      `  await expect(session.getToken()).rejects.toThrow("MyShopSession.login() is not written yet");`,
      `});`,
      ``,
      `test("reuses one session per user, and sends raw requests", async ({ api }) => {`,
      `  const credentials = { email: "qa@example.com", password: "x" };`,
      `  expect(api.session(credentials)).toBe(api.session({ ...credentials, email: "QA@example.com" }));`,
      `  expect(api.session(credentials)).not.toBe(api.session({ ...credentials, password: "y" }));`,
      `  expect(await api.raw("get", "/missing")).toHaveStatus(404);`,
      `});`,
      ``,
    ].join("\n"),
  );
});
afterAll(async () => {
  rmSync(DIR, RM);
  await new Promise<void>((r) => api.close(() => r()));
});

describe("the product template", () => {
  it("becomes a package named after the product, with no placeholder left", () => {
    expect(JSON.parse(readFileSync(join(DIR, "products", "my-shop", "shared", "package.json"), "utf8")).name).toBe(
      `${SCOPE}/my-shop`,
    );
    for (const file of product.created) {
      expect(readFileSync(join(DIR, file), "utf8"), file).not.toMatch(/__\w+__|@scope/);
    }
  });

  it("adds the product's .env.example block with its own prefix", () => {
    expect(readFileSync(join(DIR, ".env.example"), "utf8")).toContain(
      "# my-shop\nMY_SHOP_API_BASE_URL=http://localhost:3000/api\nMY_SHOP_WEB_BASE_URL=",
    );
  });

  it("type-checks inside the platform", () => {
    expect(typecheckProject(join(DIR, "tsconfig.json"))).toEqual([]);
  }, 60_000);

  it("gives module tests working fixtures", () => {
    expect(results.filter((t) => t.file === "fixtures.spec.ts").map((t) => t.status)).toEqual([
      "expected",
      "expected",
      "expected",
    ]);
  });
});

describe("the module template", () => {
  it("names its example tests after the module, with no placeholder left", () => {
    expect(checkout.created).toEqual([
      "products/my-shop/modules/checkout/README.md",
      "products/my-shop/modules/checkout/api/checkout.example.spec.ts",
      "products/my-shop/modules/checkout/ui/checkout.example.spec.ts",
    ]);
    for (const file of checkout.created) {
      expect(readFileSync(join(DIR, file), "utf8"), file).not.toMatch(/__\w+__|@scope/);
    }
  });

  it("is in CODEOWNERS, with the platform owners reviewing it until its team has a GitHub team", () => {
    expect(checkout.codeowners).toBe("updated");
    expect(readFileSync(join(DIR, ".github", "CODEOWNERS"), "utf8")).toContain(
      "# /products/my-shop/modules/checkout/  team payments has no GitHub team",
    );
  });

  it("runs the API example against the product's API, and skips the UI example without a web address", () => {
    // Both examples are named checkout.example.spec.ts: tell them apart by folder
    const api = results.find((t) => t.path.includes("/checkout/api/"));
    const ui = results.find((t) => t.path.includes("/checkout/ui/"));
    expect(api).toMatchObject({ title: "the API is up", status: "expected" });
    expect(ui).toMatchObject({ status: "skipped" });
  });
});

// One Playwright run for all tests above: MY_SHOP_API_BASE_URL points at the local API (with a trailing
// slash, which config trims); no MY_SHOP_WEB_BASE_URL, so UI tests skip (CI has no browsers anyway)
// error: shown by toMatchObject when a test fails, so the failure says why
let results: { file: string; path: string; title: string; status: string; error?: string }[];
beforeAll(async () => {
  const env: NodeJS.ProcessEnv = { ...process.env, CI: "", MY_SHOP_API_BASE_URL: `${apiUrl}/` };
  delete env.MY_SHOP_ADMIN_EMAIL;
  delete env.MY_SHOP_WEB_BASE_URL;
  // Not execSync: it would block this process, and the local API above runs in it
  let out: string;
  try {
    out = (await promisify(exec)("npx playwright test", { cwd: DIR, env })).stdout;
  } catch (err) {
    out = (err as { stdout: string }).stdout;
  }
  type Suite = {
    file?: string;
    specs?: {
      title: string;
      file: string;
      tests: { status: string; results: { error?: { message: string } }[] }[];
    }[];
    suites?: Suite[];
  };
  const specs = (s: Suite): NonNullable<Suite["specs"]> => [...(s.specs ?? []), ...(s.suites ?? []).flatMap(specs)];
  const report = JSON.parse(out) as { suites: Suite[] };
  results = report.suites.flatMap(specs).map((spec) => ({
    file: spec.file.split("/").pop()!,
    path: spec.file,
    title: spec.title,
    status: spec.tests[0].status,
    error: spec.tests[0].results.at(-1)?.error?.message,
  }));
}, 120_000);
