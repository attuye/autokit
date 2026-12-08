// Reads what our k6 handleSummary writes. Data shape verified on k6 v2.4.0.

interface K6Metric {
    type: "trend" | "rate" | "counter" | "gauge";
    contains?: string;
    values: Record<string, number>;
    thresholds?: Record<string, { ok: boolean }>; // ok: true = passed
}

interface K6Group {
    name: string;
    groups?: K6Group[];
    checks?: { name: string; passes: number; fails: number }[];
}

export interface K6SummaryData {
    state?: { testRunDurationMs?: number };
    metrics: Record<string, K6Metric>;
    root_group?: K6Group;
}

/** One k6 run, as written by the generated handleSummary. */
export interface PerfRecord {
    autokit: 1;
    scenario: string;
    profile?: string;
    finishedAt: string; // ISO
    data: K6SummaryData;
    failures?: PerfFailure[]; // added by "autokit perf"; absent after a plain "k6 run"
}

export interface PerfFailure {
    check: string;   // "loginUser body shape"
    message: string; // "GET /api/v3/user/login → HTTP 200 application/json: response is not valid JSON · body: ..."
}

export type PerfStatus = "pass" | "warn" | "fail";

export interface PerfSummary {
    scenario: string;
    profile?: string;
    finishedAt: string;
    status: PerfStatus; // fail: a threshold failed · warn: checks failed · pass: neither
    durationMs: number;
    requests: number;
    rps: number;
    failedRate: number; // share of failed HTTP requests, 0..1
    vusMax: number;
    latency: { avg?: number; med?: number; p90?: number; p95?: number; max?: number };
    checks: { passes: number; fails: number };
    checkList: { name: string; passes: number; fails: number }[];
    thresholds: { metric: string; expr: string; ok: boolean; actual?: number; unit: "ms" | "%" | "" }[];
    failures: { name: string; passes: number; fails: number; message?: string }[];
}

const num = (m: K6Metric | undefined, key: string): number | undefined => {
    const v = m?.values?.[key];
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
};

function allChecks(group: K6Group | undefined, prefix = ""): PerfSummary["checkList"] {
    if (!group) return [];
    const here = prefix + (group.name ? `${group.name} › ` : "");
    return [
        ...(group.checks ?? []).map((c) => ({ name: here + c.name, passes: c.passes, fails: c.fails })),
        ...(group.groups ?? []).flatMap((g) => allChecks(g, here)),
    ];
}

/** Parses one results file; undefined if it isn't an AutoKit perf record. */
export function parsePerfRecord(text: string): PerfRecord | undefined {
    try {
        const r = JSON.parse(text);
        if (r?.autokit !== 1 || typeof r.scenario !== "string" || typeof r.finishedAt !== "string") return undefined;
        if (!r.data || typeof r.data.metrics !== "object") return undefined;
        return r as PerfRecord;
    } catch {
        return undefined;
    }
}

export function summarizePerf(r: PerfRecord): PerfSummary {
    const m = r.data.metrics ?? {};
    const dur = m.http_req_duration;
    const thresholds = Object.entries(m).flatMap(([metric, x]) =>
        Object.entries(x.thresholds ?? {}).map(([expr, t]) => {
            const stat = /^\s*([a-z]+(?:\([\d.]+\))?)/i.exec(expr)?.[1]; // "p(95)" from "p(95)<500", "rate" from "rate<0.01"
            const unit: "ms" | "%" | "" = x.type === "rate" ? "%" : x.contains === "time" ? "ms" : "";
            return { metric, expr, ok: t.ok === true, actual: stat ? num(x, stat) : undefined, unit };
        }));
    const checks = { passes: num(m.checks, "passes") ?? 0, fails: num(m.checks, "fails") ?? 0 };
    const status: PerfStatus = thresholds.some((t) => !t.ok) ? "fail" : checks.fails ? "warn" : "pass";
    const checkList = allChecks(r.data.root_group);
    const messageFor = (name: string) =>
        (r.failures ?? []).find((f) => name === f.check || name.endsWith(` › ${f.check}`))?.message;
    return {
        scenario: r.scenario,
        profile: r.profile,
        finishedAt: r.finishedAt,
        status,
        durationMs: r.data.state?.testRunDurationMs ?? 0,
        requests: num(m.http_reqs, "count") ?? 0,
        rps: num(m.http_reqs, "rate") ?? 0,
        failedRate: num(m.http_req_failed, "rate") ?? 0, // rate only: its passes/fails are inverted
        vusMax: num(m.vus_max, "max") ?? num(m.vus_max, "value") ?? 0,
        latency: { avg: num(dur, "avg"), med: num(dur, "med"), p90: num(dur, "p(90)"), p95: num(dur, "p(95)"), max: num(dur, "max") },
        checks,
        checkList,
        failures: checkList.filter((c) => c.fails > 0).map((c) => ({ ...c, message: messageFor(c.name) })),
        thresholds,
    };
}

/** Newest run of each scenario (and profile), newest first. */
export function latestPerScenario(records: PerfRecord[]): PerfRecord[] {
    const latest = new Map<string, PerfRecord>();
    for (const r of records) {
        const key = `${r.scenario}|${r.profile ?? ""}`;
        const seen = latest.get(key);
        if (!seen || r.finishedAt > seen.finishedAt) latest.set(key, r);
    }
    return [...latest.values()].sort((a, b) => b.finishedAt.localeCompare(a.finishedAt));
}

export function perfCause(message?: string): string {
    if (!message) return "check failed";
    if (message.includes("no response:")) return "no response from the server";
    if (/\(expected \d{3}\)/.test(message)) return "unexpected HTTP status";
    return "response does not match the spec";
}

export interface PerfFailureGroup {
    label: string;
    message?: string;
    checks: PerfSummary["failures"];
}

/** Same idea as the API's "Failures by cause": one group per cause and message. */
export function groupPerfFailures(failures: PerfSummary["failures"]): PerfFailureGroup[] {
    const groups = new Map<string, PerfFailureGroup>();
    for (const f of failures) {
        const label = perfCause(f.message);
        // Ignore the "GET /path → " prefix and numbers, so one cause across endpoints is one group
        const key = `${label}|${(f.message ?? "").replace(/^\S+ \S+ → /, "").replace(/\d+/g, "N")}`;
        const g = groups.get(key) ?? { label, message: f.message, checks: [] };
        g.checks.push(f);
        groups.set(key, g);
    }
    return [...groups.values()].sort((a, b) => b.checks.length - a.checks.length);
}