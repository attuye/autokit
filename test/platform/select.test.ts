import { describe, expect, it } from "vitest";
import { addModule, addProduct, addTeam, newPlatformConfig } from "../../src/modules/platform/config.js";
import { affectedProjects, listProjects, selectProjects } from "../../src/modules/platform/select.js";

// shop: checkout (payments), refunds (payments), search (catalog) · admin: users (no team)
let config = addTeam(addTeam(newPlatformConfig("@acme-qa", ["@acme/qa-leads"]), "payments"), "catalog");
config = addProduct(addProduct(config, "shop"), "admin");
config = addModule(config, "shop", "checkout", "payments");
config = addModule(config, "shop", "refunds", "payments");
config = addModule(config, "shop", "search", "catalog");
config = addModule(config, "admin", "users");

const names = (projects: { project: string }[]) => projects.map((p) => p.project);

describe("listProjects", () => {
  it("lists one project per module, sorted, with its team", () => {
    expect(listProjects(config)).toEqual([
      { project: "admin-users", product: "admin", module: "users", team: undefined },
      { project: "shop-checkout", product: "shop", module: "checkout", team: "payments" },
      { project: "shop-refunds", product: "shop", module: "refunds", team: "payments" },
      { project: "shop-search", product: "shop", module: "search", team: "catalog" },
    ]);
  });
});

describe("selectProjects", () => {
  it("selects everything without filters", () => {
    expect(names(selectProjects(config, {}))).toHaveLength(4);
  });

  it("filters by product, module and team", () => {
    expect(names(selectProjects(config, { products: ["shop"] }))).toEqual([
      "shop-checkout",
      "shop-refunds",
      "shop-search",
    ]);
    expect(names(selectProjects(config, { modules: ["users", "search"] }))).toEqual(["admin-users", "shop-search"]);
    expect(names(selectProjects(config, { teams: ["payments"] }))).toEqual(["shop-checkout", "shop-refunds"]);
  });

  it("combines filters of different kinds: product and team", () => {
    expect(names(selectProjects(config, { products: ["admin"], teams: ["payments"] }))).toEqual([]);
    expect(names(selectProjects(config, { products: ["shop"], teams: ["catalog"] }))).toEqual(["shop-search"]);
  });

  it("stops on a name that is not in the config, listing the ones that are", () => {
    expect(() => selectProjects(config, { products: ["shopp"] })).toThrow(
      'No product "shopp" in autokit.platform.json (products: shop, admin)',
    );
    expect(() => selectProjects(config, { teams: ["pay"] })).toThrow('No team "pay"');
    expect(() => selectProjects(config, { modules: ["cart"] })).toThrow('No module "cart"');
  });
});

describe("affectedProjects", () => {
  const affected = (...files: string[]) => names(affectedProjects(config, files).projects);

  it("runs a module for changes in its own folder", () => {
    expect(affected("products/shop/modules/checkout/api/pay.spec.ts")).toEqual(["shop-checkout"]);
  });

  it("runs every module of a product for changes in its shared package", () => {
    expect(affected("products/shop/shared/src/api/clients/cart.ts")).toEqual([
      "shop-checkout",
      "shop-refunds",
      "shop-search",
    ]);
  });

  it("runs everything for organization packages and root config, and says which file", () => {
    expect(affectedProjects(config, ["README.md", "packages/qa-data/src/unique.ts"])).toMatchObject({
      everything: "packages/qa-data/src/unique.ts",
    });
    for (const file of ["autokit.platform.json", "playwright.config.ts", "package-lock.json"]) {
      expect(affected(file), file).toHaveLength(4);
    }
  });

  it("runs nothing for docs, other products' READMEs and unregistered folders", () => {
    expect(affected("README.md", "products/README.md", "products/shop/README.md", ".env.example")).toEqual([]);
    expect(affected("products/shop/modules/old/a.spec.ts", "products/gone/shared/src/index.ts")).toEqual([]);
  });

  it("accepts Windows paths and joins several changes", () => {
    expect(affected("products\\admin\\modules\\users\\ui\\x.spec.ts", "./products/shop/modules/search/a.ts")).toEqual([
      "admin-users",
      "shop-search",
    ]);
  });
});
