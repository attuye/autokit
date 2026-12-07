import { describe, expect, it } from "vitest";
import type { GenerateResult } from "../../src/modules/page_objects/generate.js";
import { buildFingerprints, type FingerprintFile } from "../../src/modules/ui/fingerprints.js";
import type { PageOutcome } from "../../src/modules/ui/generateUi.js";

const record = (url: string) => ({ url, auth: false, generatedAt: "old", elements: {} });

const existing: FingerprintFile = {
    version: 1,
    pages: { LoginPage: record("/login"), SecurePage: record("/secure"), RemovedPage: record("/gone") },
};

const scanned = (name: string): PageOutcome => ({
    page: { name, url: `/${name}`, ai: false },
    result: { members: [] } as unknown as GenerateResult,
});

const pagesOf = (outcomes: PageOutcome[], config: string[]) =>
    JSON.parse(buildFingerprints(outcomes, existing, config).content).pages;

describe("buildFingerprints", () => {
    it("refreshes scanned pages and keeps pages that were not scanned", () => {
        const pages = pagesOf([scanned("LoginPage")], ["LoginPage", "SecurePage"]);
        expect(pages.LoginPage.generatedAt).not.toBe("old");
        expect(pages.SecurePage.generatedAt).toBe("old");
    });

    it("keeps the previous record of a page that failed", () => {
        const failed: PageOutcome = { page: { name: "SecurePage", url: "/secure", ai: false }, error: "HTTP 500" };
        expect(pagesOf([failed], ["SecurePage"]).SecurePage.generatedAt).toBe("old");
    });

    it("drops pages that are no longer in the config", () => {
        expect(pagesOf([], ["LoginPage"])).not.toHaveProperty("RemovedPage");
    });
});