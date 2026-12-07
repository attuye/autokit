import { describe, expect, it } from "vitest";
import { normalize, skipReason, templateOf, type CrawlScope } from "../../src/modules/crawl/urls.js";

const scope: CrawlScope = { origin: "https://app.example.com", pathPrefix: "/" };
const reason = (href: string, text = "") => skipReason(normalize(href)!, text, scope);

describe("normalize", () => {
    it("resolves relative links and drops the fragment", () => {
        expect(normalize("/a#top", "https://app.example.com/x")?.toString()).toBe("https://app.example.com/a");
    });

    it("rejects non-web links", () => {
        expect(normalize("mailto:hi@example.com")).toBeUndefined();
        expect(normalize("javascript:void(0)")).toBeUndefined();
    });
});

describe("skipReason", () => {
    it("follows normal same-site pages", () => {
        expect(reason("https://app.example.com/customers")).toBeUndefined();
    });

    it("skips other sites, files and paths outside the scope", () => {
        expect(reason("https://other.com/")).toBe("external");
        expect(reason("https://app.example.com/report.pdf")).toBe("file");
        expect(skipReason(normalize("https://app.example.com/admin")!, "", { ...scope, pathPrefix: "/app" })).toBe("out-of-scope");
    });

    it("skips links that would change data or end the session", () => {
        expect(reason("https://app.example.com/logout")).toBe("unsafe");
        expect(reason("https://app.example.com/users/5/delete")).toBe("unsafe");
        expect(reason("https://app.example.com/session?action=end", "Log out")).toBe("unsafe");
    });

    it("does not mistake similar words for unsafe ones", () => {
        expect(reason("https://app.example.com/removals-policy")).toBeUndefined();
        expect(reason("https://app.example.com/settings", "Reset filters?")).toBe("unsafe");
    });
});

describe("templateOf", () => {
    it.each([
        ["/customers/42/edit", "/customers/:id/edit"],
        ["/orders/3f2b9c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f", "/orders/:id"],
        ["/posts/507f1f77bcf86cd799439011", "/posts/:id"],
        ["/customers/", "/customers"],
        ["/", "/"],
    ])("%s → %s", (path, template) => {
        expect(templateOf(path)).toBe(template);
    });
});