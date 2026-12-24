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
      ".github/workflows/qa.yml",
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

  it("adds a CI workflow: checks and affected modules on pull requests, every module on main", () => {
    const workflow = read(".github/workflows/qa.yml");
    expect(workflow).toContain("npx autokit doctor --platform");
    expect(workflow).toContain('npx autokit run --affected --base "origin/$BASE"');
    expect(workflow).toContain("fetch-depth: 0");
    expect(workflow).toMatch(/run: npx autokit run\n/);
  });

  it("keeps values out of the workflow's commands and session files out of its artifacts", () => {
    const lines = read(".github/workflows/qa.yml")
      .split("\n")
      .filter((l) => !l.trim().startsWith("#"));
    // Secrets and event fields reach commands as environment variables, never pasted into the command line
    expect(lines.filter((l) => l.trim().startsWith("run:") && l.includes("${{"))).toEqual([]);
    expect(lines.filter((l) => l.includes(".autokit/")).map((l) => l.trim())).toEqual([".autokit/report.html"]);
  });

  it("keeps secrets and session files out of git", () => {
    const ignored = read(".gitignore").split("\n");
    expect(ignored).toEqual(expect.arrayContaining([".env", ".env.*", "!.env.example", ".autokit/", "node_modules/"]));
  });
});
