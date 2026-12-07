import { describe, expect, it } from "vitest";
import type { RunRecord, TestRecord } from "../../src/modules/flaky/reporter.js";
import { areaOf, buildFullReport } from "../../src/modules/report/data.js";
import { renderReport } from "../../src/modules/report/html.js";

const t = (title: string, project: string, file: string, outcome: TestRecord["outcome"] = "expected"): TestRecord =>
    ({ key: `${project}|${file}|${title}`, title, file, project, outcome, retries: 0, durationMs: 100 });
const run = (startedAt: string, tests: TestRecord[]): RunRecord =>
    ({ runId: startedAt, startedAt, status: "passed", tests });

describe("areaOf", () => {
    it.each([
        [{ project: "api", file: "tests/pets.spec.ts" }, "api"],
        [{ project: "chromium", file: "tests/api/users.spec.ts" }, "api"],
        [{ project: "chromium", file: "tests/users.api.spec.ts" }, "api"],
        [{ project: "chromium", file: "tests/rapid.spec.ts" }, "ui"],
        [{ project: "chromium", file: "tests/login.spec.ts" }, "ui"],
        [{ project: "setup", file: "tests/auth.setup.ts" }, undefined],
        [{ project: "chromium", file: "tests/auth.setup.ts" }, undefined],
    ])("%o → %s", (test, expected) => {
        expect(areaOf(test)).toBe(expected);
    });
});

describe("buildFullReport", () => {
    const apiRun = run("2026-12-07T10:00:00.000Z", [
        t("get pet", "api", "tests/api/pet.spec.ts"),
        t("create user", "api", "tests/api/user.spec.ts", "unexpected"),
    ]);
    const uiRun = run("2026-12-07T11:00:00.000Z", [
        t("a", "chromium", "tests/login.spec.ts"),
        t("b", "chromium", "tests/login.spec.ts"),
        t("c", "chromium", "tests/home.spec.ts"),
        t("d", "setup", "tests/auth.setup.ts"),
    ]);

    it("gives each area its own latest run", () => {
        const full = buildFullReport([apiRun, uiRun], "demo");
        expect(full.ui?.run.total).toBe(3); // setup test left out
        expect(full.api?.run.total).toBe(2);
        expect(full.api?.run.failed).toBe(1);
        expect(full.api?.run.startedAt).toBe(apiRun.startedAt);
    });

    it("leaves an area out when it never ran", () => {
        const full = buildFullReport([uiRun], "demo");
        expect(full.api).toBeUndefined();
        expect(renderReport(full)).toContain("No API tests in the recorded history.");
    });
});

describe("renderReport tabs", () => {
    it("renders three tabs and panels, with a failure count on API", () => {
        const html = renderReport(buildFullReport([
            run("2026-12-07T10:00:00.000Z", [t("x", "api", "tests/api/x.spec.ts", "unexpected"), t("y", "chromium", "tests/y.spec.ts")]),
        ], "demo"));
        for (const id of ["overview", "ui", "api"]) {
            expect(html).toContain(`data-tab="${id}"`);
            expect(html).toContain(`data-panel="${id}"`);
        }
        expect(html).toMatch(/data-tab="api"[^>]*>API<span class="tab-n">1<\/span>/);
        expect(html).not.toContain("`"); // the embedded script must stay backtick-free
    });
});