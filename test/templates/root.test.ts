import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { templatesDir } from "../../src/core/templates.js";
import { copyTemplate, type CopyResult } from "../../src/modules/platform/copyTemplate.js";

const TO = join("test", ".tmp", "root-template");
const ROOT = join(templatesDir(), "platform", "root");
const replacements = { "@scope": "@acme-qa", __AUTOKIT_VERSION__: "0.2.0" };
const read = (path: string) => readFileSync(join(TO, path), "utf8");
let copied: CopyResult;

beforeAll(async () => {
  copied = await copyTemplate(ROOT, TO, replacements);
});
afterAll(() => rmSync(TO, { recursive: true, force: true }));

describe("platform root template", () => {
  it("creates the repository's own files, with dotfiles restored", () => {
    expect(copied.created).toEqual([
      ".env.example",
      ".gitignore",
      "README.md",
      "package.json",
      "playwright.config.ts",
      "products/README.md",
      "tsconfig.json",
    ]);
  });

  it("leaves no placeholder behind", () => {
    for (const file of copied.created) {
      expect(read(file), file).not.toMatch(/@scope|__AUTOKIT_VERSION__/);
    }
    expect(read("README.md")).toMatch(/^# @acme-qa QA platform/);
  });

  it("sets up npm workspaces and depends on the AutoKit version that created it", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.name).toBe("@acme-qa/platform");
    expect(pkg.workspaces).toEqual(["packages/*", "products/*/shared"]);
    expect(pkg.devDependencies["@attuye/autokit"]).toBe("^0.2.0");
  });

  it("uses the Playwright, TypeScript and Node types versions AutoKit is tested with", () => {
    const own = JSON.parse(readFileSync("package.json", "utf8")).devDependencies;
    const template = JSON.parse(read("package.json")).devDependencies;
    for (const dep of ["@playwright/test", "typescript", "@types/node"]) expect(template[dep], dep).toBe(own[dep]);
  });

  it("keeps secrets and session files out of git", () => {
    const ignored = read(".gitignore").split("\n");
    expect(ignored).toEqual(expect.arrayContaining([".env", ".env.*", "!.env.example", ".autokit/", "node_modules/"]));
  });
});
