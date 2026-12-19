import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPlatform } from "../../src/modules/platform/init.js";
import { typecheckProject } from "./typecheck.js";
import { linkWorkspaces, ORG_PACKAGES } from "./workspace.js";
import { addModule, addProduct, readPlatformConfig, writePlatformConfig } from "../../src/modules/platform/config.js";

// A platform created by init --platform, inside test/.tmp so it finds AutoKit's own node_modules
// (Playwright, TypeScript, zod...). npm workspaces are simulated with links, so no npm install or
// network is needed here; scripts/smoke-package.mjs does the real npm install from the packed package.
// Windows may hold files for a moment after Playwright exits (antivirus, indexer): retry instead of failing
const RM = { recursive: true, force: true, maxRetries: 10, retryDelay: 200 };
const DIR = resolve("test", ".tmp", "platform-e2e");
const SCOPE = "@e2e-qa";

// What "autokit add product" and "add module" will do (milestone 3): one module with one test.
// The JSON reporter replaces platformDefaults' reporters here: AutoKit's own reporter loads from the
// installed package, which the smoke test covers.
async function addTestModule(): Promise<void> {
    await writePlatformConfig(DIR, addModule(addProduct(await readPlatformConfig(DIR), "demo"), "demo", "smoke"));
    const config = join(DIR, "playwright.config.ts");
    writeFileSync(
        config,
        readFileSync(config, "utf8").replace(`...platformDefaults,`, `...platformDefaults,\n  reporter: [["json"]],`),
    );
    const moduleDir = join(DIR, "products", "demo", "modules", "smoke");
    mkdirSync(moduleDir, { recursive: true });
    writeFileSync(
        join(moduleDir, "packages.spec.ts"),
        [
            `import { baseEnvSchema, loadEnv } from "${SCOPE}/qa-config";`,
            `import { urlPath } from "${SCOPE}/qa-api-client";`,
            `import { boundaries, uniqueEmail } from "${SCOPE}/qa-data";`,
            `import { baseTest as test, expect } from "${SCOPE}/qa-playwright";`,
            ``,
            `test("the organization packages work together", async ({ dataSeed }) => {`,
            `  expect(uniqueEmail("buyer")).toMatch(/^qa-buyer-.+@example\\.com$/);`,
            `  expect(boundaries(1, 10).aboveMax).toBe(11);`,
            `  expect(loadEnv(baseEnvSchema).TEST_ENV).toBe("local");`,
            '  expect(urlPath`/orders/${"a b"}`).toBe("/orders/a%20b");',
            `  expect(Number.isInteger(dataSeed)).toBe(true);`,
            `});`,
            ``,
        ].join("\n"),
    );
}

beforeAll(async () => {
    rmSync(DIR, RM);
    mkdirSync(DIR, { recursive: true });
    await createPlatform(DIR, { scope: SCOPE, owners: ["@e2e"] });
    linkWorkspaces(DIR, SCOPE, ORG_PACKAGES);
    await addTestModule();
});
afterAll(() => rmSync(DIR, RM));

describe("a platform created by init --platform", () => {
    it("type-checks with its own tsconfig", () => {
        expect(typecheckProject(join(DIR, "tsconfig.json"))).toEqual([]);
    }, 60_000);

    it("runs a module test that uses all four organization packages", () => {
        const env: NodeJS.ProcessEnv = { ...process.env, CI: "" };
        delete env.TEST_ENV;
        const out = execSync("npx playwright test", { cwd: DIR, env, encoding: "utf8", stdio: "pipe" });
        const report = JSON.parse(out) as { stats: { expected: number; unexpected: number } };
        expect(report.stats).toMatchObject({ expected: 1, unexpected: 0 });
        expect(existsSync(join(DIR, "autokit.platform.json"))).toBe(true);
    }, 120_000);
});
