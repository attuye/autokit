import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FullConfig, FullResult, Suite, TestCase, TestResult } from "@playwright/test/reporter";
import { afterEach, describe, expect, it } from "vitest";
import FlakyReporter, { ownershipOf, type RunRecord } from "../../src/modules/flaky/reporter.js";

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

// Just enough of Playwright's objects for onTestEnd
function fakeTest(dir: string, project: { name: string; metadata: Record<string, unknown> }): TestCase {
    return {
        parent: { project: () => project },
        location: { file: join(dir, "products/shop/modules/checkout/api/pay.spec.ts"), line: 3, column: 1 },
        titlePath: () => ["", project.name, "api/pay.spec.ts", "pays"],
        outcome: () => "expected",
    } as unknown as TestCase;
}
const passed = { retry: 0, duration: 5, errors: [] } as unknown as TestResult;

function record(project: { name: string; metadata: Record<string, unknown> }): RunRecord["tests"][number] {
    const dir = mkdtempSync(join(tmpdir(), "autokit-reporter-"));
    dirs.push(dir);
    const reporter = new FlakyReporter();
    reporter.onBegin({ configFile: join(dir, "playwright.config.ts") } as FullConfig, {} as Suite);
    reporter.onTestEnd(fakeTest(dir, project), passed);
    reporter.onEnd({ status: "passed" } as FullResult);
    const run = JSON.parse(readFileSync(join(dir, ".autokit", "runs.jsonl"), "utf8")) as RunRecord;
    return run.tests[0];
}

describe("FlakyReporter in a QA platform", () => {
    it("records each test's product, module and team from the project metadata", () => {
        const test = record({
            name: "shop-checkout",
            metadata: { product: "shop", module: "checkout", team: "payments" },
        });
        expect(test).toMatchObject({ project: "shop-checkout", product: "shop", module: "checkout", team: "payments" });
    });

    it("leaves them out in a plain project, and for a module without a team", () => {
        const plain = record({ name: "chromium", metadata: {} });
        expect(Object.keys(plain)).not.toContain("product");
        expect(ownershipOf({ product: "shop", module: "checkout", team: null })).toEqual({
            product: "shop",
            module: "checkout",
            team: undefined,
        });
    });
});