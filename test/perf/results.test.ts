import { describe, expect, it } from "vitest";
import { latestPerScenario, parsePerfRecord, summarizePerf, type K6SummaryData, type PerfRecord } from "../../src/modules/perf/results.js";

// Trimmed from a real k6 v2.4.0 handleSummary output, plus thresholds
const data: K6SummaryData = {
    state: { testRunDurationMs: 30275.7 },
    metrics: {
        http_req_duration: { type: "trend", contains: "time", values: { avg: 179.6, min: 168.8, med: 177.1, max: 268, "p(90)": 189.2, "p(95)": 196.8 }, thresholds: { "p(95)<500": { ok: true } } },
        http_req_failed: { type: "rate", contains: "default", values: { passes: 0, fails: 1644, rate: 0 }, thresholds: { "rate<0.01": { ok: true } } },
        http_reqs: { type: "counter", contains: "default", values: { count: 1644, rate: 54.3 } },
        checks: { type: "rate", contains: "default", values: { passes: 2466, fails: 0, rate: 1 } },
        vus_max: { type: "gauge", contains: "default", values: { min: 10, max: 10, value: 10 } },
    },
    root_group: {
        name: "", checks: [{ name: "Home: Status is 200", passes: 822, fails: 0 }],
        groups: [{ name: "pets", checks: [{ name: "list ok", passes: 5, fails: 1 }] }],
    },
};

const record = (over: Partial<PerfRecord> = {}): PerfRecord =>
    ({ autokit: 1, scenario: "petList", profile: "smoke", finishedAt: "2026-12-08T10:00:00.000Z", data, ...over } as PerfRecord);

describe("parsePerfRecord", () => {
    it("accepts AutoKit records and rejects anything else", () => {
        expect(parsePerfRecord(JSON.stringify(record()))?.scenario).toBe("petList");
        expect(parsePerfRecord(JSON.stringify(data))).toBeUndefined(); // raw k6 data, no wrapper
        expect(parsePerfRecord("not json")).toBeUndefined();
    });
});

describe("summarizePerf", () => {
    it("reads the k6 summary values", () => {
        const s = summarizePerf(record());
        expect(s).toMatchObject({ requests: 1644, rps: 54.3, failedRate: 0, vusMax: 10, durationMs: 30275.7 });
        expect(s.latency.p95).toBe(196.8);
        expect(s.checks).toEqual({ passes: 2466, fails: 0 });
        expect(s.thresholds).toEqual([
            { metric: "http_req_duration", expr: "p(95)<500", ok: true, actual: 196.8, unit: "ms" },
            { metric: "http_req_failed", expr: "rate<0.01", ok: true, actual: 0, unit: "%" },
        ]);
        expect(s.checkList.map((c) => c.name)).toEqual(["Home: Status is 200", "pets › list ok"]);
        expect(s.status).toBe("pass");
    });

    it("fails on a failed threshold, warns on failed checks", () => {
        const failing = structuredClone(data);
        failing.metrics.http_req_duration.thresholds = { "p(95)<100": { ok: false } };
        expect(summarizePerf(record({ data: failing })).status).toBe("fail");

        const warning = structuredClone(data);
        warning.metrics.checks.values.fails = 3;
        expect(summarizePerf(record({ data: warning })).status).toBe("warn");
    });

    it("copes with a run that has no thresholds or HTTP metrics", () => {
        const s = summarizePerf(record({ data: { metrics: {} } }));
        expect(s).toMatchObject({ requests: 0, thresholds: [], status: "pass" });
        expect(s.latency.p95).toBeUndefined();
    });
});

describe("latestPerScenario", () => {
    it("keeps the newest run per scenario and profile", () => {
        const runs = [
            record({ finishedAt: "2026-12-08T09:00:00.000Z" }),
            record({ finishedAt: "2026-12-08T11:00:00.000Z" }),
            record({ profile: "load", finishedAt: "2026-12-08T10:00:00.000Z" }),
        ];
        expect(latestPerScenario(runs).map((r) => `${r.profile} ${r.finishedAt.slice(11, 13)}`)).toEqual(["smoke 11", "load 10"]);
    });
});