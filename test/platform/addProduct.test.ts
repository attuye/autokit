import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appendEnvBlock, createProduct, findPlatformRoot } from "../../src/modules/platform/addProduct.js";
import { readPlatformConfig } from "../../src/modules/platform/config.js";
import { createPlatform } from "../../src/modules/platform/init.js";

const DIR = join("test", ".tmp", "add-product");
const read = (path: string) => readFileSync(join(DIR, path), "utf8");

beforeEach(async () => {
    mkdirSync(DIR, { recursive: true });
    await createPlatform(DIR, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
});
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("createProduct", () => {
    it("creates the product's shared package, its .env.example block and its config entry", async () => {
        const result = await createProduct(DIR, "my-shop");

        expect(result).toMatchObject({ product: "my-shop", scope: "@acme-qa", envAdded: true });
        expect(result.created).toContain("products/my-shop/shared/package.json");
        expect(result.created).toContain("products/my-shop/shared/src/fixtures.ts");
        expect(JSON.parse(read("products/my-shop/shared/package.json")).name).toBe("@acme-qa/my-shop");
        for (const file of result.created) expect(read(file), file).not.toMatch(/__\w+__|@scope/);

        expect(read(".env.example")).toContain(
            "its name (autokit add product)\n\n# my-shop\nMY_SHOP_API_BASE_URL=http://localhost:3000/api\n",
        );
        expect((await readPlatformConfig(DIR)).products).toEqual({ "my-shop": { layout: "single-api", modules: {} } });
    });

    it("adds each product's block below the previous one", async () => {
        await createProduct(DIR, "shop");
        await createProduct(DIR, "admin");
        const env = read(".env.example");
        expect(env.indexOf("SHOP_API_BASE_URL")).toBeLessThan(env.indexOf("ADMIN_API_BASE_URL"));
        expect(Object.keys((await readPlatformConfig(DIR)).products)).toEqual(["admin", "shop"]);
    });

    it("refuses a bad or repeated name before writing anything", async () => {
        await expect(createProduct(DIR, "My Shop")).rejects.toThrow('Product name "My Shop" is not valid');
        await createProduct(DIR, "shop");
        const env = read(".env.example");
        await expect(createProduct(DIR, "shop")).rejects.toThrow('Product "shop" already exists');
        expect(read(".env.example")).toBe(env);
    });

    it("refuses a products/<name> folder that the config does not know", async () => {
        mkdirSync(join(DIR, "products", "shop"), { recursive: true });
        await expect(createProduct(DIR, "shop")).rejects.toThrow("products/shop already exists");
        expect((await readPlatformConfig(DIR)).products).toEqual({});
    });
});

describe("appendEnvBlock", () => {
    it("adds a block once and keeps the file's own line endings", async () => {
        writeFileSync(join(DIR, ".env.example"), "TEST_ENV=local\r\nHTTP_TIMEOUT_MS=10000");
        expect(await appendEnvBlock(DIR, "\n# shop\nSHOP_API_BASE_URL=\n", "SHOP_API_BASE_URL=")).toBe(true);
        expect(await appendEnvBlock(DIR, "\n# shop\nSHOP_API_BASE_URL=\n", "SHOP_API_BASE_URL=")).toBe(false);
        expect(read(".env.example")).toBe(
            "TEST_ENV=local\r\nHTTP_TIMEOUT_MS=10000\r\n\r\n# shop\r\nSHOP_API_BASE_URL=\r\n",
        );
    });

    it("puts one blank line before the block, whatever blank lines the file and the block have", async () => {
        writeFileSync(join(DIR, ".env.example"), "TEST_ENV=local\n\n\n");
        await appendEnvBlock(DIR, "# shop\nSHOP_API_BASE_URL=", "SHOP_API_BASE_URL=");
        await appendEnvBlock(DIR, "\n\n# admin\nADMIN_API_BASE_URL=\n\n", "ADMIN_API_BASE_URL=");
        expect(read(".env.example")).toBe(
            "TEST_ENV=local\n\n# shop\nSHOP_API_BASE_URL=\n\n# admin\nADMIN_API_BASE_URL=\n",
        );
    });

    it("creates .env.example when it was deleted", async () => {
        rmSync(join(DIR, ".env.example"));
        await appendEnvBlock(DIR, "\n# shop\nSHOP_API_BASE_URL=\n", "SHOP_API_BASE_URL=");
        expect(read(".env.example")).toBe("# shop\nSHOP_API_BASE_URL=\n");
    });
});

describe("findPlatformRoot", () => {
    it("finds the platform from a subfolder", () => {
        expect(findPlatformRoot(join(DIR, "packages", "qa-data", "src"))).toBe(join(process.cwd(), DIR));
    });

    it("explains what to do outside a platform", () => {
        expect(() => findPlatformRoot(join(DIR, ".."))).toThrow('Run "autokit init --platform"');
    });
});