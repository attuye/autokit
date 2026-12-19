import { describe, expect, it } from "vitest";
import { CODEOWNERS_MARKER, renderCodeowners } from "../../src/modules/platform/codeowners.js";
import { addModule, addProduct, addTeam, newPlatformConfig } from "../../src/modules/platform/config.js";

const empty = newPlatformConfig("@acme-qa", ["@acme/qa-leads", "@attuye"]);

// The lines after the header
const rules = (text: string) => text.split("\n").slice(5, -1);

describe("renderCodeowners", () => {
    it("gives a new platform to its owners", () => {
        const text = renderCodeowners(empty);
        expect(text.startsWith(`${CODEOWNERS_MARKER}\n`)).toBe(true);
        expect(rules(text)).toEqual(["*           @acme/qa-leads @attuye", "/packages/  @acme/qa-leads @attuye"]);
    });

    it("gives each module to its team, and a product's shared package to all its teams", () => {
        let config = addTeam(addTeam(empty, "payments", "@acme/qa-payments"), "catalog", "@acme/qa-catalog");
        config = addProduct(config, "shop");
        config = addModule(config, "shop", "search", "catalog");
        config = addModule(config, "shop", "checkout", "payments");
        config = addModule(config, "shop", "refunds", "payments");

        expect(rules(renderCodeowners(config))).toEqual([
            "*                                 @acme/qa-leads @attuye",
            "/packages/                        @acme/qa-leads @attuye",
            "/products/shop/shared/            @acme/qa-catalog @acme/qa-payments",
            "/products/shop/modules/checkout/  @acme/qa-payments",
            "/products/shop/modules/refunds/   @acme/qa-payments",
            "/products/shop/modules/search/    @acme/qa-catalog",
        ]);
    });

    it("leaves modules without a GitHub team to the platform owners, and says why", () => {
        let config = addTeam(empty, "payments");
        config = addProduct(addProduct(config, "shop"), "admin");
        config = addModule(config, "shop", "checkout", "payments");
        config = addModule(config, "admin", "users");

        expect(rules(renderCodeowners(config))).toEqual([
            "*           @acme/qa-leads @attuye",
            "/packages/  @acme/qa-leads @attuye",
            "# /products/admin/modules/users/  no team: the platform owners review it",
            "# /products/shop/modules/checkout/  team payments has no GitHub team: the platform owners review it",
        ]);
    });

    it("is the same for the same config, so it diffs cleanly", () => {
        const config = addModule(addProduct(addTeam(empty, "a", "@acme/a"), "shop"), "shop", "cart", "a");
        expect(renderCodeowners(config)).toBe(renderCodeowners(structuredClone(config)));
    });
});