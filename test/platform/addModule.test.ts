import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createModule } from "../../src/modules/platform/addModule.js";
import { createProduct } from "../../src/modules/platform/addProduct.js";
import { readPlatformConfig } from "../../src/modules/platform/config.js";
import { createPlatform } from "../../src/modules/platform/init.js";

const DIR = join("test", ".tmp", "add-module");
const read = (path: string) => readFileSync(join(DIR, path), "utf8");

beforeEach(async () => {
  mkdirSync(DIR, { recursive: true });
  await createPlatform(DIR, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
  await createProduct(DIR, "shop");
});
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("createModule", () => {
  it("creates the module from the template and registers it", async () => {
    const result = await createModule(DIR, { product: "shop", module: "checkout" });

    expect(result).toMatchObject({ project: "shop-checkout", team: undefined, teamCreated: false });
    expect(result.created).toEqual([
      "products/shop/modules/checkout/README.md",
      "products/shop/modules/checkout/api/checkout.example.spec.ts",
      "products/shop/modules/checkout/ui/checkout.example.spec.ts",
    ]);
    expect(read(result.created[1])).toContain(`from "@acme-qa/shop"`);
    for (const file of result.created) expect(read(file), file).not.toMatch(/__\w+__|@scope/);
    expect((await readPlatformConfig(DIR)).products.shop.modules).toEqual({ checkout: {} });
  });

  it("creates a new team with its GitHub team, and reuses it for the next module", async () => {
    await createModule(DIR, { product: "shop", module: "checkout", team: "payments", teamGithub: "@acme/payments" });
    const second = await createModule(DIR, { product: "shop", module: "refunds", team: "payments" });

    expect(second.teamCreated).toBe(false);
    const config = await readPlatformConfig(DIR);
    expect(config.teams).toEqual({ payments: { github: "@acme/payments" } });
    expect(config.products.shop.modules).toEqual({ checkout: { team: "payments" }, refunds: { team: "payments" } });
  });

  it("brings CODEOWNERS up to date", async () => {
    const result = await createModule(DIR, {
      product: "shop",
      module: "checkout",
      team: "payments",
      teamGithub: "@acme/payments",
    });
    expect(result.codeowners).toBe("updated");
    expect(read(".github/CODEOWNERS")).toContain("/products/shop/modules/checkout/  @acme/payments");
  });

  it("allows a new team without a GitHub team", async () => {
    await createModule(DIR, { product: "shop", module: "checkout", team: "payments", teamGithub: "" });
    expect((await readPlatformConfig(DIR)).teams).toEqual({ payments: {} });
  });

  it("refuses bad input before writing anything", async () => {
    const before = read("autokit.platform.json");
    await expect(createModule(DIR, { product: "admin", module: "users" })).rejects.toThrow('No product "admin"');
    await expect(createModule(DIR, { product: "shop", module: "Check Out" })).rejects.toThrow("not valid");
    await expect(
      createModule(DIR, { product: "shop", module: "checkout", team: "payments", teamGithub: "payments team" }),
    ).rejects.toThrow("is not a GitHub team");
    expect(read("autokit.platform.json")).toBe(before);
    expect(() => read("products/shop/modules/checkout/README.md")).toThrow();
  });

  it("refuses a repeated module, and a folder the config does not know", async () => {
    await createModule(DIR, { product: "shop", module: "checkout" });
    await expect(createModule(DIR, { product: "shop", module: "checkout" })).rejects.toThrow("already exists");
    mkdirSync(join(DIR, "products", "shop", "modules", "refunds"), { recursive: true });
    await expect(createModule(DIR, { product: "shop", module: "refunds" })).rejects.toThrow(
      "products/shop/modules/refunds already exists",
    );
  });

  it("refuses two modules with the same Playwright project name", async () => {
    await createProduct(DIR, "shop-admin");
    await createModule(DIR, { product: "shop-admin", module: "users" });
    await expect(createModule(DIR, { product: "shop", module: "admin-users" })).rejects.toThrow(
      'share the Playwright project name "shop-admin-users" with "shop-admin/users"',
    );
  });
});
