import { describe, expect, it } from "vitest";
import {
  addModule,
  addProduct,
  addTeam,
  newPlatformConfig,
  validatePlatformConfig,
} from "../../src/modules/platform/config.js";

const empty = () => newPlatformConfig("@acme-qa", ["@acme/qa-leads"]);

describe("platform config changes", () => {
  it("builds product1 with modules owned by two teams, and stays valid", () => {
    let cfg = addProduct(empty(), "product1");
    cfg = addTeam(cfg, "team-a", "@acme/qa-team-a");
    cfg = addTeam(cfg, "team-b");
    cfg = addModule(cfg, "product1", "order", "team-a");
    cfg = addModule(cfg, "product1", "notification", "team-b");
    cfg = addModule(cfg, "product1", "reports");

    expect(cfg.teams).toEqual({ "team-a": { github: "@acme/qa-team-a" }, "team-b": {} });
    expect(cfg.products.product1).toEqual({
      layout: "single-api",
      modules: { order: { team: "team-a" }, notification: { team: "team-b" }, reports: {} },
    });
    expect(validatePlatformConfig(cfg)).toEqual([]);
  });

  it("never changes the config it was given", () => {
    const before = empty();
    addProduct(before, "product1");
    expect(before.products).toEqual({});
  });

  it("explains every mistake", () => {
    const cfg = addTeam(addProduct(empty(), "product1"), "team-a");
    expect(() => addProduct(cfg, "Product 2")).toThrow(/Product name "Product 2" is not valid/);
    expect(() => addProduct(cfg, "product1")).toThrow(/Product "product1" already exists/);
    expect(() => addTeam(cfg, "team-a")).toThrow(/Team "team-a" already exists/);
    expect(() => addTeam(cfg, "team-c", "acme/qa")).toThrow(/is not a GitHub team/);
    expect(() => addModule(cfg, "shop", "order")).toThrow(/No product "shop" \(products: product1\).*add product shop/);
    expect(() => addModule(cfg, "product1", "order", "team-x")).toThrow(/No team "team-x"/);
    const withOrder = addModule(cfg, "product1", "order");
    expect(() => addModule(withOrder, "product1", "order")).toThrow(/Module "product1\/order" already exists/);
  });
});
