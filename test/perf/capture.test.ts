import { describe, expect, it } from "vitest";
import { attachFailures, parseK6Log } from "../../src/modules/perf/capture.js";

const LINE = JSON.stringify({
    level: "warning", source: "console", time: "2026-12-08T02:40:00+03:00",
    msg: "[autokit] loginUser body shape failed: GET /api/v3/user/login → HTTP 200 application/json: response is not valid JSON · body: Logged in user session: 1",
});

describe("parseK6Log", () => {
    it("reads AutoKit failure lines", () => {
        expect(parseK6Log(LINE)?.failure).toEqual({
            check: "loginUser body shape",
            message: "GET /api/v3/user/login → HTTP 200 application/json: response is not valid JSON · body: Logged in user session: 1",
        });
    });

    it("keeps other log lines without a failure, and ignores non-JSON", () => {
        expect(parseK6Log(JSON.stringify({ level: "error", msg: "thresholds on metrics 'checks' have been crossed" }))?.failure).toBeUndefined();
        expect(parseK6Log("running (0m30.6s)")).toBeUndefined();
    });
});

describe("attachFailures", () => {
    it("adds failures to an AutoKit record only", () => {
        const record = JSON.stringify({ autokit: 1, scenario: "all", finishedAt: "2026-12-08T00:00:00.000Z", data: { metrics: {} } });
        const failures = [{ check: "a", message: "m" }];
        expect(JSON.parse(attachFailures(record, failures)!).failures).toEqual(failures);
        expect(attachFailures("{}", failures)).toBeUndefined();
    });
});