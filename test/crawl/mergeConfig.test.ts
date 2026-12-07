import { describe, expect, it } from "vitest";
import type { CrawledPage } from "../../src/modules/crawl/crawl.js";
import { mergeIntoConfig } from "../../src/modules/crawl/mergeConfig.js";

const found = (url: string, isLogin = false): CrawledPage => ({
    url, path: new URL(url).pathname, template: "", title: "", depth: 0, elements: 3, isLogin, similar: 0,
});

describe("mergeIntoConfig", () => {
    it("creates a config with relative paths and marks login pages", () => {
        const { config } = mergeIntoConfig(undefined, [found("https://x.com/login", true), found("https://x.com/dashboard")], "https://x.com", ".autokit/auth.json");
        expect(config).toEqual({
            baseUrl: "https://x.com",
            auth: ".autokit/auth.json",
            pages: [
                { name: "LoginPage", path: "/login", auth: false },
                { name: "DashboardPage", path: "/dashboard" },
            ],
        });
    });

    it("keeps existing pages and their settings, and only adds new ones", () => {
        const existing = { baseUrl: "https://x.com", pages: [{ name: "Dash", path: "/dashboard", root: "main", ai: true }] };
        const { config, added } = mergeIntoConfig(existing, [found("https://x.com/dashboard"), found("https://x.com/settings")], "https://x.com");
        expect(config.pages[0]).toEqual({ name: "Dash", path: "/dashboard", root: "main", ai: true });
        expect(added.map((p) => p.path)).toEqual(["/settings"]);
    });

    it("respects a base URL with a path", () => {
        const existing = { baseUrl: "https://x.com/app", pages: [] };
        const { added } = mergeIntoConfig(existing, [found("https://x.com/app/orders")], "https://x.com");
        expect(added[0]).toEqual({ name: "AppOrdersPage", path: "/orders" });
    });

    it("numbers names that are already taken", () => {
        const existing = { baseUrl: "https://x.com", pages: [{ name: "UsersPage", url: "https://other.com/users" }] };
        const { added } = mergeIntoConfig(existing, [found("https://x.com/users")], "https://x.com");
        expect(added[0].name).toBe("Users2Page");
    });
});