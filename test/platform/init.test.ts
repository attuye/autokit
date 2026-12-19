import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { autokitVersion } from "../../src/core/version.js";
import { readPlatformConfig } from "../../src/modules/platform/config.js";
import {
  checkFolder,
  createPlatform,
  normalizeScope,
  parseOwners,
  scopeFromFolder,
} from "../../src/modules/platform/init.js";

const DIR = join("test", ".tmp", "init-platform");
const read = (path: string) => readFileSync(join(DIR, path), "utf8");
const answers = { scope: "@acme-qa", owners: ["@acme/qa-leads"] };

beforeEach(() => mkdirSync(DIR, { recursive: true }));
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("init --platform answers", () => {
  it("normalizes scopes and owners", () => {
    expect(normalizeScope(" Acme-QA ")).toBe("@acme-qa");
    expect(normalizeScope("@acme-qa")).toBe("@acme-qa");
    expect(parseOwners("attuye, @acme/qa-leads  @x")).toEqual(["@attuye", "@acme/qa-leads", "@x"]);
    expect(parseOwners("  ")).toEqual([]);
  });

  it("suggests a scope from the folder name", () => {
    expect(scopeFromFolder("/work/acme-qa")).toBe("@acme-qa");
    expect(scopeFromFolder(join("work", "Acme QA Tests"))).toBe("@acme-qa-tests");
  });
});

describe("createPlatform", () => {
  it("creates root files, organization packages and autokit.platform.json", async () => {
    const result = await createPlatform(DIR, answers);

    expect(result.created.slice(0, 9)).toEqual([
      "autokit.platform.json",
      ".env.example",
      ".github/workflows/qa.yml",
      ".gitignore",
      "README.md",
      "package.json",
      "playwright.config.ts",
      "products/README.md",
      "tsconfig.json",
    ]);
    expect(result.created).toContain("packages/qa-api-client/src/session.ts");
    expect(result.kept).toEqual([]);

    expect(await readPlatformConfig(DIR)).toEqual({ ...answers, teams: {}, products: {} });
    expect(JSON.parse(read("package.json")).devDependencies["@attuye/autokit"]).toBe(`^${autokitVersion}`);
    expect(JSON.parse(read("packages/qa-playwright/package.json")).dependencies["@acme-qa/qa-data"]).toBe("*");
    for (const file of result.created) expect(read(file), file).not.toMatch(/@scope|__AUTOKIT_VERSION__/);
  });

  it("keeps what a new GitHub repository already has and adds the missing .gitignore lines", async () => {
    writeFileSync(join(DIR, "README.md"), "# acme-qa\n");
    writeFileSync(join(DIR, ".gitignore"), "node_modules/\n.env");
    mkdirSync(join(DIR, ".git"));

    const result = await createPlatform(DIR, answers);
    expect(result.kept).toEqual([".gitignore", "README.md"]);
    expect(read("README.md")).toBe("# acme-qa\n");
    expect(result.gitignoreAdded).toEqual([
      ".env.*",
      "!.env.example",
      ".autokit/",
      "test-results/",
      "playwright-report/",
      "blob-report/",
    ]);
    expect(read(".gitignore")).toMatch(/^node_modules\/\n\.env\n\n# Added by AutoKit\n\.env\.\*\n/);
  });
});

describe("createPlatform and CODEOWNERS", () => {
  it("writes .github/CODEOWNERS for the platform owners", async () => {
    expect((await createPlatform(DIR, answers)).codeowners).toBe("created");
    expect(read(".github/CODEOWNERS")).toContain("/packages/  @acme/qa-leads");
  });

  it("keeps a CODEOWNERS the new repository already has", async () => {
    mkdirSync(join(DIR, ".github"));
    writeFileSync(join(DIR, ".github", "CODEOWNERS"), "* @someone\n");
    expect((await createPlatform(DIR, answers)).codeowners).toBe("foreign");
    expect(read(".github/CODEOWNERS")).toBe("* @someone\n");
  });
});

describe("createPlatform with a Windows .gitignore", () => {
  it("adds missing lines with the file's own CRLF endings, and never repeats lines it has", async () => {
    writeFileSync(join(DIR, ".gitignore"), "node_modules/\r\n.env\r\n.autokit/\r\n");
    const result = await createPlatform(DIR, answers);
    expect(result.gitignoreAdded).not.toContain(".autokit/");
    expect(result.gitignoreAdded).toContain("!.env.example");
    expect(read(".gitignore")).toMatch(
      /^node_modules\/\r\n\.env\r\n\.autokit\/\r\n\r\n# Added by AutoKit\r\n\.env\.\*\r\n/,
    );
    expect(read(".gitignore")).not.toMatch(/[^\r]\n/); // no mixed line endings
  });
});

describe("checkFolder", () => {
  it("refuses a folder that is already a platform or another project", async () => {
    writeFileSync(join(DIR, "autokit.platform.json"), "{}");
    await expect(checkFolder(DIR)).rejects.toThrow(/already a QA platform/);
    rmSync(join(DIR, "autokit.platform.json"));

    writeFileSync(join(DIR, "package.json"), "{}");
    await expect(checkFolder(DIR, true)).rejects.toThrow(/already has a package\.json/);
  });

  it("asks for --force when other files are there, and then never overwrites them", async () => {
    writeFileSync(join(DIR, "notes.txt"), "mine");
    await expect(checkFolder(DIR)).rejects.toThrow(/not empty: notes\.txt.*--force/);

    await createPlatform(DIR, answers, true);
    expect(read("notes.txt")).toBe("mine");
    expect(existsSync(join(DIR, "packages", "qa-config", "src", "index.ts"))).toBe(true);
  });
});
