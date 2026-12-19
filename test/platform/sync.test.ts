import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createModule } from "../../src/modules/platform/addModule.js";
import { createProduct } from "../../src/modules/platform/addProduct.js";
import { createPlatform } from "../../src/modules/platform/init.js";
import { CODEOWNERS_FILE, describeChanges, runSync, syncPlatform } from "../../src/modules/platform/sync.js";

const DIR = join("test", ".tmp", "sync");
const FILE = join(DIR, CODEOWNERS_FILE);
const read = () => readFileSync(FILE, "utf8");

beforeEach(async () => {
    mkdirSync(DIR, { recursive: true });
    await createPlatform(DIR, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
    rmSync(join(DIR, ".github"), { recursive: true, force: true }); // start without CODEOWNERS
    await createProduct(DIR, "shop");
});
afterEach(() => {
    rmSync(DIR, { recursive: true, force: true });
    vi.restoreAllMocks();
});

describe("syncPlatform", () => {
    it("creates .github/CODEOWNERS, then leaves it alone while nothing changed", async () => {
        expect((await syncPlatform(DIR)).codeowners).toBe("created");
        expect(read()).toContain("/packages/  @acme/qa-leads");
        expect((await syncPlatform(DIR)).codeowners).toBe("unchanged");
    });

    it("updates it when a module gets a team", async () => {
        await syncPlatform(DIR);
        await createModule(DIR, { product: "shop", module: "checkout", team: "payments", teamGithub: "@acme/qa-pay" });
        expect((await syncPlatform(DIR)).codeowners).toBe("updated");
        expect(read()).toContain("/products/shop/modules/checkout/  @acme/qa-pay");
    });

    it("does not count CRLF line endings as a change", async () => {
        await syncPlatform(DIR);
        writeFileSync(FILE, read().replace(/\n/g, "\r\n"));
        expect((await syncPlatform(DIR)).codeowners).toBe("unchanged");
    });

    it("only reports without write", async () => {
        expect((await syncPlatform(DIR, { write: false })).codeowners).toBe("created");
        expect(existsSync(FILE)).toBe(false);
    });

    it("keeps a CODEOWNERS that AutoKit did not write, unless forced", async () => {
        mkdirSync(join(DIR, ".github"));
        writeFileSync(FILE, "* @someone\n");
        expect((await syncPlatform(DIR)).codeowners).toBe("foreign");
        expect(read()).toBe("* @someone\n");
        expect((await syncPlatform(DIR, { force: true })).codeowners).toBe("updated");
        expect(read()).toContain("@acme/qa-leads");
    });
});

describe("describeChanges", () => {
    it("lists rules to remove and to add, ignoring re-aligned columns", () => {
        const before = "*    @a\n/x/  @b\n";
        const after = "*         @a\n/longer/  @c\n";
        expect(describeChanges(before, after)).toEqual(["- /x/ @b", "+ /longer/ @c"]);
    });
});

describe("runSync", () => {
    beforeEach(() => {
        vi.spyOn(console, "log").mockImplementation(() => { });
        vi.spyOn(console, "error").mockImplementation(() => { });
    });

    it("--check fails while CODEOWNERS is missing or out of date, and passes once synced", async () => {
        await expect(runSync({ cwd: DIR, check: true })).rejects.toThrow(".github/CODEOWNERS is missing");
        expect(existsSync(FILE)).toBe(false);

        await runSync({ cwd: DIR });
        await runSync({ cwd: DIR, check: true });

        await createModule(DIR, { product: "shop", module: "cart", team: "web", teamGithub: "@acme/qa-web" });
        await expect(runSync({ cwd: DIR, check: true })).rejects.toThrow("does not match autokit.platform.json");
        expect(vi.mocked(console.error).mock.calls.map(([line]) => line)).toEqual([
            "    + /products/shop/shared/ @acme/qa-web",
            "    + /products/shop/modules/cart/ @acme/qa-web",
        ]);
    });

    it("explains a CODEOWNERS that AutoKit did not write", async () => {
        mkdirSync(join(DIR, ".github"));
        writeFileSync(FILE, "* @someone\n");
        await expect(runSync({ cwd: DIR })).rejects.toThrow("was not written by AutoKit, so it was left alone");
    });
});