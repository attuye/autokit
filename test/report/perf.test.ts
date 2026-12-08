import { describe, expect, it } from "vitest";
import type { PerfRecord } from "../../src/modules/perf/results.js";
import { buildFullReport, buildPerf } from "../../src/modules/report/data.js";
import { renderReport } from "../../src/modules/report/html.js";

const rec = (scenario: string, finishedAt: string, p95: number, ok = true, profile = "smoke"): PerfRecord => ({
    autokit: 1, scenario, profile, finishedAt,
    data: {
        metrics: {
            http_req_duration: { type: "trend", contains: "time", values: { "p(95)": p95, med: p95 / 2 }, thresholds: { "p(95)<500": { ok } } },
            http_reqs: { type: "counter", values: { count: 10, rate: 1 } },
            checks: { type: "rate", values: { passes: 10, fails: 0, rate: 1 } },
        },
    },
});

describe("buildPerf", () => {
    it("keeps a history per scenario and profile, newest scenario first", () => {
        const p = buildPerf([
            rec("pet", "2026-12-08T10:00:00.000Z", 100),
            rec("pet", "2026-12-08T12:00:00.000Z", 812, false),
            rec("store", "2026-12-08T11:00:00.000Z", 50),
            rec("pet", "2026-12-08T09:00:00.000Z", 400, true, "load"),
        ])!;
        expect(p.scenarios.map((s) => s.key)).toEqual(["pet|smoke", "store|smoke", "pet|load"]);
        expect(p.scenarios[0].history.map((h) => h.latency.p95)).toEqual([100, 812]);
        expect(p.failed).toBe(1);
    });

    it("is undefined without records", () => {
        expect(buildPerf([])).toBeUndefined();
    });
});

describe("Performance tab", () => {
    it("renders scenarios, the failure count and actual threshold values", () => {
        const html = renderReport(buildFullReport([], "demo", new Date(), [rec("pet", "2026-12-08T12:00:00.000Z", 812, false)]));
        expect(html).toContain('data-panel="perf"');
        expect(html).toMatch(/data-tab="perf"[^>]*>Performance<span class="tab-n">1<\/span>/);
        expect(html).toContain("actual 812ms");
        expect(html).toContain("thresholds failed"); // listed under Needs attention
    });

    it("shows an empty state without k6 results", () => {
        expect(renderReport(buildFullReport([], "demo"))).toContain("No k6 results yet");
    });

    it("groups failing checks by cause, with the API's response", () => {
        const r = rec("all", "2026-12-08T12:00:00.000Z", 39);
        r.data.metrics.checks = { type: "rate", values: { passes: 80, fails: 10, rate: 0.889 }, thresholds: { "rate>0.99": { ok: false } } };
        r.data.root_group = { name: "", groups: [{ name: "loginUser", checks: [{ name: "loginUser body shape", passes: 0, fails: 10 }] }] };
        r.failures = [{ check: "loginUser body shape", message: "GET /api/v3/user/login → HTTP 200 application/json: response is not valid JSON · body: Logged in" }];
        const html = renderReport(buildFullReport([], "demo", new Date(), [r]));
        expect(html).toContain("Failures by cause");
        expect(html).toContain("response does not match the spec");
        expect(html).toContain("response is not valid JSON");
        expect(html).toContain("loginUser › loginUser body shape <span class=\"muted\">· 10 of 10 failed");
        expect(html).not.toContain("Why it failed");
    });
});