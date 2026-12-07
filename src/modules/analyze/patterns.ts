import { categorize } from "../flaky/categorize.js";
import type { RunRecord, TestRecord } from "../flaky/reporter.js";

export type Severity = "high" | "medium" | "info";

export interface Finding {
    severity: Severity;
    title: string;
    evidence: string;
    advice: string;
    tests: string[]; // test keys this finding explains
}

const MIN_FAILED = 3; // patterns need at least this many failures
const SHARE = 0.8;    // ...and must cover this share of them

const label = (t: TestRecord) => `${t.title} (${t.file})`;

function mostCommon(items: TestRecord[], keyOf: (t: TestRecord) => string | undefined) {
    const groups = new Map<string, TestRecord[]>();
    for (const t of items) {
        const k = keyOf(t);
        if (k !== undefined) groups.set(k, [...(groups.get(k) ?? []), t]);
    }
    let best: { key: string; items: TestRecord[] } | undefined;
    for (const [key, group] of groups) if (!best || group.length > best.items.length) best = { key, items: group };
    return best;
}

const covers = (group: TestRecord[], failed: TestRecord[]) => group.length >= MIN_FAILED && group.length / failed.length >= SHARE;

// Group statuses by meaning: a wrong path gives 404 for GET but 405 for POST/PUT
function statusSignal(code: number): string {
    if (code === 404 || code === 405) return "not-found";
    if (code === 401 || code === 403) return "auth";
    if (code >= 500) return "server";
    return String(code);
}

function describeSignal(signal: string): string {
    if (signal === "not-found") return 'an "endpoint not found" status (404/405)';
    if (signal === "auth") return "an auth error (401/403)";
    if (signal === "server") return "a server error (5xx)";
    return `HTTP ${signal}`;
}

function adviceForSignal(signal: string): string {
    if (signal === "not-found") return "Check the base URL and API path: autokit doctor shows which <API>_BASE_URL is used.";
    if (signal === "auth") return "Check credentials: the session, token or API key may be missing or expired.";
    if (signal === "server") return "The server itself is failing: check its logs (e.g. docker logs <container>) before debugging tests.";
    return "Many tests got the same status: check the environment before debugging individual tests.";
}

export function analyzeRun(run: RunRecord, previous?: RunRecord): Finding[] {
    const failed = run.tests.filter((t) => t.outcome === "unexpected");
    const findings: Finding[] = [];
    const add = (severity: Severity, title: string, evidence: string, advice: string, tests: TestRecord[]) =>
        findings.push({ severity, title, evidence, advice, tests: tests.map((t) => t.key) });

    if (failed.length) {
        // 1. The same kind of HTTP status everywhere: usually the environment, not the tests
        const status = mostCommon(failed, (t) => (t.httpStatus ? statusSignal(t.httpStatus.received) : undefined));
        if (status && covers(status.items, failed)) {
            const counts = new Map<number, number>();
            for (const t of status.items) counts.set(t.httpStatus!.received, (counts.get(t.httpStatus!.received) ?? 0) + 1);
            const breakdown = [...counts].sort((a, b) => b[1] - a[1]).map(([code, n]) => `${n} × ${code}`).join(", ");
            add("high", "Environment problem likely",
                `${status.items.length} of ${failed.length} failed tests got ${describeSignal(status.key)}: ${breakdown}`,
                adviceForSignal(status.key), status.items);
        }

        // 2. Nothing answers
        const network = failed.filter((t) => categorize(t.error) === "network");
        if (network.length >= MIN_FAILED || (network.length > 0 && network.length === failed.length)) {
            add("high", "Server unreachable", `${network.length} test(s) could not connect: ${network[0].error}`,
                "Check the server is running (e.g. docker start <container>) and the host and port in the base URL.", network);
        }

        // 3. Setup failed: other failures may only be consequences
        const setup = failed.filter((t) => /setup/i.test(t.project) || /\.setup\.[cm]?[jt]s$/.test(t.file));
        if (setup.length) {
            add("high", "Setup failed", setup.map(label).join(", "),
                "Fix setup first: tests that depend on it may be failing or skipped because of it.", setup);
        }

        // 4. Mostly timeouts
        const timeouts = failed.filter((t) => categorize(t.error) === "timeout");
        if (timeouts.length >= MIN_FAILED && timeouts.length / failed.length >= 0.6) {
            add("medium", "Many timeouts", `${timeouts.length} of ${failed.length} failures are timeouts`,
                "The app may be slow or partly down: check it responds normally before investigating tests.", timeouts);
        }

        // 5. Elements missing on several pages
        const missing = failed.filter((t) => t.locatorIssue === "not-found");
        if (missing.length >= MIN_FAILED && new Set(missing.map((t) => t.file)).size >= 2) {
            add("medium", "Elements not found across pages",
                `${missing.length} locators failed in ${new Set(missing.map((t) => t.file)).size} files`,
                "If pages redirect to login, the session expired (autokit doctor, autokit login). Otherwise the UI changed: autokit heal.",
                missing);
        }

        // 6. One error behind most failures (unless an environment finding already explains it)
        const sameError = mostCommon(failed, (t) => t.error?.replace(/\d+/g, "N").slice(0, 120));
        if (sameError && covers(sameError.items, failed) && !findings.some((f) => f.severity === "high")) {
            add("medium", "One root cause", `${sameError.items.length} failures share the same error: ${sameError.items[0].error}`,
                "Fix this one error first, then rerun.", sameError.items);
        }

        // 7. Concentrated in one file
        const byFile = mostCommon(failed, (t) => t.file);
        if (byFile && covers(byFile.items, failed) && run.tests.some((t) => t.file !== byFile.key)) {
            add("info", `Failures concentrated in ${byFile.key}`, `${byFile.items.length} of ${failed.length} failures are in this file`,
                "Look at its beforeAll / beforeEach and shared state first.", byFile.items);
        }
    }

    // 8. Compared with the previous run
    if (previous) {
        const passedBefore = new Set(previous.tests.filter((t) => t.outcome === "expected" || t.outcome === "flaky").map((t) => t.key));
        const failedBefore = new Set(previous.tests.filter((t) => t.outcome === "unexpected").map((t) => t.key));
        const regressions = failed.filter((t) => passedBefore.has(t.key));
        const fixed = run.tests.filter((t) => t.outcome !== "unexpected" && t.outcome !== "skipped" && failedBefore.has(t.key));
        if (regressions.length) {
            add("medium", "New failures since the previous run", regressions.slice(0, 5).map(label).join(", ") + (regressions.length > 5 ? ", …" : ""),
                "These passed last time: look at what changed since then (code, data or environment).", regressions);
        }
        if (fixed.length) {
            findings.push({
                severity: "info", title: `${fixed.length} test(s) fixed since the previous run`,
                evidence: fixed.slice(0, 5).map(label).join(", ") + (fixed.length > 5 ? ", …" : ""), advice: "", tests: []
            });
        }
    }

    const order: Record<Severity, number> = { high: 0, medium: 1, info: 2 };
    return findings.sort((a, b) => order[a.severity] - order[b.severity]);
}

// Failures that no pattern explains: the ones to investigate individually
export function unexplained(run: RunRecord, findings: Finding[]): TestRecord[] {
    const covered = new Set(findings.flatMap((f) => f.tests));
    return run.tests.filter((t) => t.outcome === "unexpected" && !covered.has(t.key));
}