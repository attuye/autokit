import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PageOutcome } from "../../src/modules/ui/generateUi.js";
import { missingNameWarnings, staleAuthWarnings } from "../../src/modules/ui/specGen.js";

const DIR = join("test", ".tmp", "specGen");

// Only the fields staleAuthWarnings reads
const outcome = (name: string, needsLogin: boolean) =>
  ({
    page: { name, authFile: needsLogin ? "/x/.autokit/auth.json" : undefined },
    result: {},
  }) as unknown as PageOutcome;

const spec = (file: string, content: string) => writeFileSync(join(DIR, "specs", file), content);

beforeEach(() => mkdirSync(join(DIR, "specs"), { recursive: true }));
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("staleAuthWarnings", () => {
  it("warns when a public page's kept spec still uses storageState", () => {
    spec("checkboxesPage.spec.ts", `test.use({ storageState: AUTH_FILE });\n`);
    const [w] = staleAuthWarnings([outcome("CheckboxesPage", false)], DIR);
    expect(w).toContain("has no login in the config");
  });

  it("warns when a page behind login has a spec without storageState", () => {
    spec("securePage.spec.ts", `import { test } from "../fixtures";\n`);
    const [w] = staleAuthWarnings([outcome("SecurePage", true)], DIR);
    expect(w).toContain("needs login in the config");
  });

  it("treats a commented-out storageState line as removed", () => {
    spec("checkboxesPage.spec.ts", `// test.use({ storageState: AUTH_FILE });\n`);
    expect(staleAuthWarnings([outcome("CheckboxesPage", false)], DIR)).toEqual([]);
  });

  it("is quiet when spec and config agree, or the spec does not exist yet", () => {
    spec("securePage.spec.ts", `test.use({ storageState: AUTH_FILE });\n`);
    expect(staleAuthWarnings([outcome("SecurePage", true), outcome("NewPage", true)], DIR)).toEqual([]);
  });
});

describe("missingNameWarnings", () => {
  // LoginPage now has usernameInput (with fillUsernameInput) and a login() flow
  const login = {
    page: { name: "LoginPage" },
    result: {
      members: [{ prop: "usernameInput", action: { name: "fillUsernameInput" } }],
      flowList: [{ name: "login" }],
    },
  } as unknown as PageOutcome;

  it("lists elements and methods the kept spec uses but the page object lost", () => {
    spec(
      "loginPage.spec.ts",
      [
        "await loginPage.goto();",
        "await expect(loginPage.usernameInput).toBeVisible();",
        "await expect(loginPage.textboxInput).toBeVisible();",
        "await loginPage.signIn(username!, password!);",
        "await loginPage.login(username!, password!);",
        "await expect(loginPage.page).toHaveURL(/secure/);",
      ].join("\n"),
    );
    const [w] = missingNameWarnings([login], DIR);
    expect(w).toContain("uses names LoginPage no longer has: textboxInput, signIn()");
  });

  it("is quiet when every name still exists", () => {
    spec("loginPage.spec.ts", "await loginPage.fillUsernameInput('x');\nawait loginPage.login('a', 'b');\n");
    expect(missingNameWarnings([login], DIR)).toEqual([]);
  });
});
