import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  newPlatformConfig,
  normalizeGithub,
  PlatformConfigError,
  readPlatformConfig,
  validatePlatformConfig,
  writePlatformConfig,
  type PlatformConfig,
} from "../../src/modules/platform/config.js";

const DIR = join("test", ".tmp", "platform-config");

const valid = (): PlatformConfig => ({
  scope: "@acme-qa",
  owners: ["@acme/qa-leads"],
  teams: { "team-a": { github: "@acme/qa-team-a" }, "team-b": {} },
  products: {
    product1: {
      layout: "single-api",
      modules: { order: { team: "team-a" }, auth: { team: "team-a" }, notification: { team: "team-b" } },
    },
  },
});

beforeEach(() => mkdirSync(DIR, { recursive: true }));
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("validatePlatformConfig", () => {
  it("accepts a valid config and a new empty one", () => {
    expect(validatePlatformConfig(valid())).toEqual([]);
    expect(validatePlatformConfig(newPlatformConfig("@acme-qa", ["@attuye"]))).toEqual([]);
  });

  it("lists every problem at once", () => {
    const cfg = valid() as unknown as Record<string, unknown>;
    cfg.scope = "Acme";
    cfg.owners = ["qa-leads"];
    (cfg.teams as Record<string, unknown>)["Team C"] = { github: "acme/team-c" };
    const products = cfg.products as Record<string, { layout: string; modules: Record<string, { team?: string }> }>;
    products.product1.layout = "services";
    products.product1.modules.order.team = "team-x";
    products["Product 2"] = { layout: "single-api", modules: {} };

    expect(validatePlatformConfig(cfg)).toEqual([
      `"scope" must be an npm scope like "@acme-qa" (lowercase), got "Acme"`,
      `"owners": "qa-leads" is not a GitHub @user or @org/team`,
      `team "Team C": names use lowercase letters, digits and hyphens`,
      `team "Team C": "github" must be an @org/team, got "acme/team-c"`,
      `product "product1": "layout" must be "single-api", got "services"`,
      `module "product1/order": team "team-x" is not in "teams"`,
      `product "Product 2": names use lowercase letters, digits and hyphens`,
    ]);
  });

  it("rejects missing sections and an empty owner list", () => {
    expect(validatePlatformConfig({ scope: "@a", owners: [] })).toEqual([
      `"owners" must list at least one GitHub user or team, e.g. ["@acme/qa-leads"]`,
      `"teams" must be an object (it may be empty: {})`,
      `"products" must be an object (it may be empty: {})`,
    ]);
    expect(validatePlatformConfig([])).toEqual(["the file must contain a JSON object"]);
  });
});

describe("readPlatformConfig and writePlatformConfig", () => {
  it("writes sorted names in a fixed order and reads them back", async () => {
    await writePlatformConfig(DIR, valid());
    const text = readFileSync(join(DIR, "autokit.platform.json"), "utf8");
    expect(text.endsWith("}\n")).toBe(true);
    expect(Object.keys(JSON.parse(text).products.product1.modules)).toEqual(["auth", "notification", "order"]);
    expect(await readPlatformConfig(DIR)).toEqual(valid());
  });

  it("explains a missing file, broken JSON and invalid content", async () => {
    await expect(readPlatformConfig(DIR)).rejects.toThrow(/No autokit\.platform\.json in .*autokit init --platform/);

    writeFileSync(join(DIR, "autokit.platform.json"), "{ scope: ");
    await expect(readPlatformConfig(DIR)).rejects.toThrow(/has a problem:\n {2}- not valid JSON/);

    writeFileSync(join(DIR, "autokit.platform.json"), JSON.stringify({ ...valid(), scope: "x", owners: [] }));
    const error = await readPlatformConfig(DIR).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PlatformConfigError);
    expect((error as PlatformConfigError).problems).toHaveLength(2);
    expect((error as Error).message).toMatch(/has 2 problems:/);
  });
});

describe("normalizeGithub", () => {
  it("adds the @ when it is missing, for PowerShell users who leave it out", () => {
    expect(normalizeGithub("acme/qa-leads")).toBe("@acme/qa-leads");
    expect(normalizeGithub(" @attuye ")).toBe("@attuye");
    expect(normalizeGithub("")).toBe("");
  });
});
