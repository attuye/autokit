import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { writeOutputs, type OutputFile } from "../../src/core/writeOutputs.js";
import type { GenerateResult } from "../../src/modules/page_objects/generate.js";
import { actionName } from "../../src/modules/page_objects/naming.js";
import { renderPageObject, type ActionKind, type Flow, type PageObjectMember } from "../../src/modules/page_objects/template.js";
import { generateFixtures } from "../../src/modules/ui/fixturesGen.js";
import type { PageOutcome } from "../../src/modules/ui/generateUi.js";
import { generateSpecs } from "../../src/modules/ui/specGen.js";
import { typecheck } from "./typecheck.js";

const OUT = join("test", ".tmp", "ui");
const read = (path: string) => readFileSync(join(OUT, path), "utf8");

const member = (prop: string, locatorCode: string, kind: ActionKind | null, unique = true): PageObjectMember => ({
    prop,
    locatorCode,
    unique,
    role: null,
    label: prop,
    action: kind ? { kind, name: actionName(kind, prop) } : null,
});

function outcome(name: string, url: string, members: PageObjectMember[], flows: Flow[], authFile?: string): PageOutcome {
    const result = {
        className: name,
        code: renderPageObject(name, url, members, flows),
        total: members.length,
        notUnique: members.filter((m) => !m.unique).length,
        skipped: 0,
        aiRenamed: 0,
        flows: flows.length,
        warnings: [],
        members,
        flowList: flows,
        stableNames: 0,
    } as GenerateResult;
    return { page: { name, url, ai: false, authFile }, result };
}

beforeAll(async () => {
    rmSync(OUT, { recursive: true, force: true });

    const username = member("usernameInput", 'getByRole("textbox", { name: "Username", exact: true })', "fill");
    const password = member("passwordInput", 'getByLabel("Password", { exact: true })', "fill");
    const login = member("loginButton", 'getByRole("button", { name: "Login" })', "click");
    const remove = member("deleteButton", 'getByRole("button", { name: "Delete" })', "click", false);
    const loginFlow: Flow = {
        name: "login",
        params: ["username", "password"],
        steps: [{ member: username, arg: "username" }, { member: password, arg: "password" }, { member: login }],
    };

    const outcomes = [
        outcome("LoginPage", "https://example.com/login", [username, password, login, remove], [loginFlow]),
        outcome("SecurePage", "https://example.com/secure", [member("logoutLink", 'getByRole("link", { name: "Logout" })', "click")], [], ".autokit/auth.json"),
    ];

    const files: OutputFile[] = [
        ...outcomes.map((o) => ({ path: `pages/${o.page.name}.ts`, content: o.result!.code })),
        generateFixtures(outcomes.map((o) => o.page.name))!,
        ...generateSpecs(outcomes),
    ];
    await writeOutputs(files, OUT, { force: true, quiet: true });
});

describe("gen-ui templates", () => {
    it("compile together: page objects, fixtures and specs", () => {
        expect(typecheck(OUT)).toEqual([]);
    }, 60_000);

    it("render flow methods that call the action methods", () => {
        expect(read("pages/LoginPage.ts")).toContain("await this.fillUsername(username);");
    });

    it("flag non-unique locators in the page object", () => {
        expect(read("pages/LoginPage.ts")).toContain("// TODO: matches more than one element");
    });

    it("leave non-unique elements out of the smoke test", () => {
        const spec = read("specs/loginPage.spec.ts");
        expect(spec).toContain("loginPage.loginButton).toBeVisible()");
        expect(spec).not.toContain("loginPage.deleteButton).toBeVisible()");
    });

    it("use env vars for flows and skip when they are missing", () => {
        const spec = read("specs/loginPage.spec.ts");
        expect(spec).toContain("process.env.LOGIN_USERNAME");
        expect(spec).toContain("test.skip(!username || !password");
    });

    it("apply the session only to protected pages", () => {
        expect(read("specs/securePage.spec.ts")).toContain("test.use({ storageState: AUTH_FILE });");
        expect(read("specs/loginPage.spec.ts")).not.toContain("storageState");
    });
});