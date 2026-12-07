import { describe, expect, it } from "vitest";
import { analyzeRun, unexplained } from "../../src/modules/analyze/patterns.js";
import type { TestRecord } from "../../src/modules/flaky/reporter.js";
import { rec, run } from "../helpers.js";

const fail = (title: string, over: Partial<TestRecord> = {}) =>
    rec({ title, key: title, outcome: "unexpected", error: "Error: boom", ...over });

const titles = (r: ReturnType<typeof analyzeRun>) => r.map((f) => f.title);

describe("analyzeRun", () => {
    it("blames the environment when every failure got the same HTTP status", () => {
        const tests = ["a", "b", "c", "d"].map((t) => fail(t, { httpStatus: { expected: 200, received: 404 } }));
        const [f] = analyzeRun(run(tests));
        expect(f.severity).toBe("high");
        expect(f.evidence).toContain("4 of 4 failed tests got");
        expect(f.evidence).toContain("4 × 404");
        expect(f.advice).toContain("base URL");
    });

    it("does not blame the environment for a few unrelated failures", () => {
        const tests = [
            fail("a", { httpStatus: { expected: 200, received: 404 } }),
            fail("b", { httpStatus: { expected: 200, received: 500 }, error: "x" }),
            fail("c", { error: "Error: expect(received).toBe(expected)" }),
        ];
        expect(analyzeRun(run(tests)).filter((f) => f.severity === "high")).toEqual([]);
    });

    it("detects an unreachable server", () => {
        const tests = ["a", "b", "c"].map((t) => fail(t, { error: "apiRequestContext.get: connect ECONNREFUSED 127.0.0.1:8080" }));
        expect(titles(analyzeRun(run(tests)))).toContain("Server unreachable");
    });

    it("flags a failed setup project", () => {
        const tests = [fail("log in", { project: "setup", file: "tests/auth.setup.ts" }), fail("x")];
        expect(titles(analyzeRun(run(tests)))).toContain("Setup failed");
    });

    it("points to heal or the session when elements are missing on several pages", () => {
        const tests = [
            fail("a", { file: "login.spec.ts", locatorIssue: "not-found" }),
            fail("b", { file: "cart.spec.ts", locatorIssue: "not-found" }),
            fail("c", { file: "cart.spec.ts", locatorIssue: "not-found" }),
        ];
        const f = analyzeRun(run(tests)).find((x) => x.title === "Elements not found across pages");
        expect(f?.advice).toContain("autokit heal");
    });

    it("reports new failures and fixes compared with the previous run", () => {
        const previous = run([rec({ title: "a", key: "a" }), fail("b")], 0);
        const latest = run([fail("a"), rec({ title: "b", key: "b" })], 1);
        const result = titles(analyzeRun(latest, previous));
        expect(result).toContain("New failures since the previous run");
        expect(result).toContain("1 test(s) fixed since the previous run");
    });

    it("lists failures that no pattern explains", () => {
        const latest = run([fail("lonely", { error: "Error: something unique" })]);
        const findings = analyzeRun(latest);
        expect(unexplained(latest, findings).map((t) => t.key)).toEqual(["lonely"]);
    });

    it("treats 404 and 405 as the same wrong-path signal", () => {
        const tests = [
            ...["a", "b", "c"].map((t) => fail(t, { httpStatus: { expected: 200, received: 404 } })),
            ...["d", "e"].map((t) => fail(t, { httpStatus: { expected: 200, received: 405 } })),
        ];
        const [f] = analyzeRun(run(tests));
        expect(f.title).toBe("Environment problem likely");
        expect(f.evidence).toContain("3 × 404, 2 × 405");
    });
});