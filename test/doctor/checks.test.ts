import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkGitignore,
  checkNodeTypes,
  checkPlaywrightConfig,
  checkSession,
  checkApiBaseUrls,
} from "../../src/modules/doctor/checks.js";

const DIR = join("test", ".tmp", "doctor");
const write = (name: string, content: string) => writeFileSync(join(DIR, name), content);

beforeEach(() => mkdirSync(DIR, { recursive: true }));
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("checkPlaywrightConfig", () => {
  it("finds the reporter and numeric retries", () => {
    write("playwright.config.ts", `export default { retries: 1, reporter: [["list"], ["@attuye/autokit/reporter"]] };`);
    expect(checkPlaywrightConfig(DIR).map((r) => r.level)).toEqual(["ok", "ok"]);
  });

  it("warns about a missing reporter and retries: 0", () => {
    write("playwright.config.ts", `export default { retries: 0, reporter: "html" };`);
    expect(checkPlaywrightConfig(DIR).map((r) => r.level)).toEqual(["warn", "warn"]);
  });

  it("warns when retries is 0 outside CI", () => {
    write(
      "playwright.config.ts",
      `export default { retries: process.env.CI ? 2 : 0, reporter: [["@attuye/autokit/reporter"]] };`,
    );
    const result = checkPlaywrightConfig(DIR)[1];
    expect(result.level).toBe("warn");
    expect(result.fix).toContain("process.env.CI ? 2 : 1");
  });

  it("accepts the CI ternary when local runs retry", () => {
    write("playwright.config.ts", `export default { retries: process.env.CI ? 2 : 1 };`);
    expect(checkPlaywrightConfig(DIR)[1]).toMatchObject({ level: "ok", title: "retries: 2 in CI, 1 locally" });
  });

  it("treats any other retries expression as info", () => {
    write("playwright.config.ts", `export default { retries: Number(process.env.RETRIES) };`);
    expect(checkPlaywrightConfig(DIR)[1].level).toBe("info");
  });
});

describe("checkNodeTypes", () => {
  it("skips projects without TypeScript", () => {
    expect(checkNodeTypes(DIR)).toBeUndefined();
  });

  it("warns when a TypeScript project has no @types/node", () => {
    write("tsconfig.json", "{}");
    expect(checkNodeTypes(DIR)?.level).toBe("warn");
  });

  it("is ok when @types/node is installed", () => {
    write("tsconfig.json", "{}");
    mkdirSync(join(DIR, "node_modules", "@types", "node"), { recursive: true });
    expect(checkNodeTypes(DIR)?.level).toBe("ok");
  });
});

describe("checkGitignore", () => {
  it("accepts .autokit/ in any common form", () => {
    write(".gitignore", "node_modules/\n/.autokit\n");
    expect(checkGitignore(DIR).level).toBe("ok");
  });

  it("fails when .autokit/ is missing", () => {
    write(".gitignore", "node_modules/\n");
    expect(checkGitignore(DIR).level).toBe("fail");
  });
});

describe("checkSession", () => {
  const session = (cookies: { name: string; expires: number }[]) =>
    write("auth.json", JSON.stringify({ cookies, origins: [] }));

  it("fails when every expiring cookie has expired", () => {
    session([{ name: "sid", expires: Date.now() / 1000 - 60 }]);
    expect(checkSession(DIR, join(DIR, "auth.json"), true).level).toBe("fail");
  });

  it("accepts a fresh session", () => {
    session([{ name: "sid", expires: Date.now() / 1000 + 3600 }]);
    expect(checkSession(DIR, join(DIR, "auth.json"), true).level).toBe("ok");
  });

  it("warns about old browser-session cookies", () => {
    session([{ name: "rack.session", expires: -1 }]);
    const twoDaysAgo = (Date.now() - 2 * 86_400_000) / 1000;
    utimesSync(join(DIR, "auth.json"), twoDaysAgo, twoDaysAgo);
    expect(checkSession(DIR, join(DIR, "auth.json"), true).level).toBe("warn");
  });

  it("only informs about a missing optional session", () => {
    expect(checkSession(DIR, join(DIR, "missing.json"), false).level).toBe("info");
  });
});

describe("checkApiBaseUrls", () => {
  const client = [
    'const BASE_URL_ENV = "SHOP_API_BASE_URL";',
    'const SPEC_BASE_URL = "https://api.shop.example";',
  ].join("\n");

  beforeEach(() => {
    mkdirSync(join(DIR, "tests", "api", "clients"), { recursive: true });
    writeFileSync(join(DIR, "tests", "api", "clients", "base.ts"), client);
  });

  it("warns when the variable is missing and the fallback is a remote server", () => {
    const [r] = checkApiBaseUrls(DIR);
    expect(r.level).toBe("warn");
    expect(r.title).toContain("https://api.shop.example");
    expect(r.fix).toContain("not a local server");
  });

  it("is ok when .env sets the variable", () => {
    write(".env", "SHOP_API_BASE_URL=http://localhost:3000\n");
    const [r] = checkApiBaseUrls(DIR);
    expect(r.level).toBe("ok");
    expect(r.title).toBe("SHOP_API_BASE_URL → http://localhost:3000");
  });
});
