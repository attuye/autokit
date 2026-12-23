import { describe, expect, it } from "vitest";
import { buildFullReport, moduleSummaries, ownershipOptions } from "../../src/modules/report/data.js";
import { rec, run } from "../helpers.js";

// A test in a QA platform: the reporter records product, module and team from the project
const owned = (product: string, module: string, team: string | undefined, over: Parameters<typeof rec>[0] = {}) =>
    rec({
        project: `${product}-${module}`,
        file: `products/${product}/modules/${module}/api/a.spec.ts`,
        product,
        module,
        team,
        ...over,
    });

describe("ownershipOptions", () => {
    it("lists the products, modules and teams the tests have, sorted", () => {
        const tests = [
            owned("shop", "search", "catalog"),
            owned("shop", "checkout", "payments"),
            owned("admin", "users", undefined),
            owned("shop", "checkout", "payments", { title: "second" }),
        ];
        expect(ownershipOptions(tests)).toEqual({
            products: ["admin", "shop"],
            modules: ["admin/users", "shop/checkout", "shop/search"],
            teams: ["catalog", "payments"],
        });
    });

    it("is undefined outside a QA platform", () => {
        expect(ownershipOptions([rec({}), rec({ title: "b" })])).toBeUndefined();
    });
});

describe("moduleSummaries", () => {
    it("counts each module's results, with its team", () => {
        const latest = run([
            owned("shop", "checkout", "payments", { title: "a", outcome: "expected", durationMs: 100 }),
            owned("shop", "checkout", "payments", { title: "b", outcome: "unexpected", durationMs: 50 }),
            owned("shop", "checkout", "payments", { title: "c", outcome: "flaky" }),
            owned("admin", "users", undefined, { outcome: "skipped" }),
        ]);
        expect(moduleSummaries([latest])).toEqual([
            expect.objectContaining({
                product: "admin",
                module: "users",
                team: undefined,
                total: 1,
                skipped: 1,
                passRate: 0,
            }),
            expect.objectContaining({
                product: "shop",
                module: "checkout",
                team: "payments",
                total: 3,
                passed: 1,
                failed: 1,
                flaky: 1,
                passRate: 2 / 3,
                startedAt: latest.startedAt,
            }),
        ]);
    });

    it("takes each module from the latest run that ran it, so a partial run leaves the others as they were", () => {
        const full = run(
            [owned("shop", "checkout", "payments", { outcome: "unexpected" }), owned("shop", "search", "catalog")],
            0,
        );
        const affected = run([owned("shop", "checkout", "payments")], 1);
        const rows = moduleSummaries([full, affected]);
        expect(rows.map((r) => [r.module, r.failed, r.startedAt])).toEqual([
            ["checkout", 0, affected.startedAt],
            ["search", 0, full.startedAt],
        ]);
    });
});

describe("buildFullReport in a QA platform", () => {
    it("adds the by-module rows and the filter options", () => {
        const report = buildFullReport([run([owned("shop", "checkout", "payments")])], "acme-qa");
        expect(report.modules?.map((m) => `${m.product}/${m.module}`)).toEqual(["shop/checkout"]);
        expect(report.api?.ownership).toEqual({ products: ["shop"], modules: ["shop/checkout"], teams: ["payments"] });
    });

    it("leaves both out for a plain project", () => {
        const report = buildFullReport([run([rec({})])], "demo");
        expect(report.modules).toBeUndefined();
        expect(report.ui?.ownership).toBeUndefined();
    });
});