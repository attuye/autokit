import { expect, test } from "@scope/__product__";

// An example to replace with __module__'s real UI tests. Page objects belong in @scope/__product__ (src/pages),
// so every module of __product__ can use them; assertions stay here in the tests.
test.describe("__module__: UI", () => {
    // Decided before the browser starts, from the baseURL fixture alone
    test.skip(({ baseURL }) => !baseURL, "Set __PRODUCT___WEB_BASE_URL to run __product__'s UI tests");

    test("the home page opens without page errors or accessibility problems", async ({ page, checkAccessibility }) => {
        await page.goto("/");
        await expect(page).toHaveTitle(/.+/);
        // Scans for WCAG 2.1 AA problems. Narrow it while known issues are being fixed:
        //   await checkAccessibility(page, { include: "main", disableRules: ["color-contrast"] });
        await checkAccessibility(page);
    });
});