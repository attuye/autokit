import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { templatesDir } from "../../src/core/templates.js";
import { applyReplacements, copyTemplate } from "../../src/modules/platform/copyTemplate.js";

const DIR = join("test", ".tmp", "copy-template");
const FROM = join(DIR, "template");
const TO = join(DIR, "repo");

const write = (path: string, content: string) => {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, content);
};
const read = (path: string) => readFileSync(join(TO, path), "utf8");

beforeEach(() => {
  write(join(FROM, "package.json"), `{ "name": "@scope/qa-data" }\n`);
  write(
    join(FROM, "src", "index.ts"),
    `import { x } from "@scope/qa-config";\nimport { y } from "@scope/qa-config";\n`,
  );
  write(join(FROM, "products", "__product__", "README.md"), "# __product__\n");
  write(join(FROM, "dot.gitignore"), ".env\n");
});
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("applyReplacements", () => {
  it("replaces every occurrence of every key", () => {
    expect(
      applyReplacements("@scope/a and @scope/b in __product__", { "@scope/": "@acme/", __product__: "shop" }),
    ).toBe("@acme/a and @acme/b in shop");
  });
});

describe("copyTemplate", () => {
  it("copies every file, replacing in contents and paths", async () => {
    const result = await copyTemplate(FROM, TO, { "@scope/": "@acme-qa/", __product__: "shop" });
    expect(result).toEqual({
      created: [".gitignore", "package.json", "products/shop/README.md", "src/index.ts"],
      kept: [],
    });
    expect(read("package.json")).toBe(`{ "name": "@acme-qa/qa-data" }\n`);
    expect(read("src/index.ts")).not.toContain("@scope/");
    expect(read("products/shop/README.md")).toBe("# shop\n");
  });

  it("never overwrites a file that is already there", async () => {
    await copyTemplate(FROM, TO, { "@scope/": "@acme-qa/" });
    writeFileSync(join(TO, "src", "index.ts"), "// changed by the team\n");

    const again = await copyTemplate(FROM, TO, { "@scope/": "@acme-qa/" });
    expect(again.created).toEqual([]);
    expect(again.kept).toHaveLength(4);
    expect(read("src/index.ts")).toBe("// changed by the team\n");
  });

  it("fills in what is missing and keeps the rest", async () => {
    write(join(TO, "package.json"), "{}\n");
    const result = await copyTemplate(FROM, TO);
    expect(result.kept).toEqual(["package.json"]);
    expect(result.created).toHaveLength(3);
    expect(read("package.json")).toBe("{}\n");
  });

  it("writes LF line endings even when a template was saved with CRLF (Windows)", async () => {
    write(join(FROM, "dot.env.example"), "TEST_ENV=local\r\nHTTP_TIMEOUT_MS=10000\r\n");
    await copyTemplate(FROM, TO);
    expect(read(".env.example")).toBe("TEST_ENV=local\nHTTP_TIMEOUT_MS=10000\n");
  });

  it("explains a missing template folder", async () => {
    await expect(copyTemplate(join(DIR, "nope"), TO)).rejects.toThrow(/Template folder not found/);
  });

  it("turns the real organization packages into @acme-qa packages", async () => {
    const result = await copyTemplate(join(templatesDir(), "platform", "packages"), TO, { "@scope/": "@acme-qa/" });
    for (const pkg of ["qa-config", "qa-api-client", "qa-data", "qa-playwright"]) {
      expect(JSON.parse(read(`${pkg}/package.json`)).name).toBe(`@acme-qa/${pkg}`);
    }
    for (const file of result.created) expect(read(file), file).not.toContain("@scope/");
    expect(existsSync(join(TO, "qa-api-client", "src", "services.ts"))).toBe(true);
  });
});
