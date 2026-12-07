import { describe, expect, it } from "vitest";
import { buildFullReport, buildReportData, summarize } from "../../src/modules/report/data.js";
import { renderReport } from "../../src/modules/report/html.js";
import { rec, run } from "../helpers.js";

const latest = run([
    rec({ title: "passes", key: "a", outcome: "expected", durationMs: 1000 }),
    rec({ title: "retried", key: "b", outcome: "flaky", durationMs: 2000 }),
    rec({ title: "breaks", key: "c", outcome: "unexpected", error: "TimeoutError: locator.click: Timeout 5000ms exceeded." }),
    rec({ title: "later", key: "d", outcome: "skipped" }),
], 1);

describe("summarize", () => {
    it("counts outcomes and computes the pass rate over tests that ran", () => {
        expect(summarize(latest)).toMatchObject({ total: 4, passed: 1, flaky: 1, failed: 1, skipped: 1, passRate: 2 / 3 });
    });
});

describe("buildReportData", () => {
    it("lists failures first and groups them by cause", () => {
        const data = buildReportData([latest], "demo");
        expect(data.tests[0].title).toBe("breaks");
        expect(data.failureGroups).toEqual([
            expect.objectContaining({ label: "timeout", tests: [{ title: "breaks", file: "tests/login.spec.ts" }] }),
        ]);
    });
});

describe("renderReport", () => {
    it("escapes test titles and errors so they can't inject HTML", () => {
        const evil = run([rec({ title: "<script>alert(1)</script>", key: "x", outcome: "unexpected", error: '<img src=x onerror="hack()">' })]);
        const html = renderReport(buildFullReport([evil], "<b>demo</b>"));
        expect(html).not.toContain("<script>alert(1)</script>");
        expect(html).not.toContain("<img src=x");
        expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
        expect(html).toContain("&lt;b&gt;demo&lt;/b&gt;");
    });

    it("is self-contained: no external scripts, styles or fonts", () => {
        const html = renderReport(buildFullReport([latest], "demo"));
        expect(html).not.toMatch(/<script[^>]+src=/);
        expect(html).not.toMatch(/<link[^>]+href=/);
        expect(html).not.toContain("@import");
    });

    it("shows the run history chart only when there is history", () => {
        expect(renderReport(buildFullReport([latest], "demo"))).not.toContain('class="history"');
        expect(renderReport(buildFullReport([run([rec({})], 0), latest], "demo"))).toContain('class="history"');
    });
});