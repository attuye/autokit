import { parsePerfRecord, type PerfFailure } from "./results.js";

export interface K6LogEntry {
    level: string;
    msg: string;
    failure?: PerfFailure;
}

const FAIL = /^\[autokit\] (.+?) failed: ([\s\S]*)$/;

/** One stderr line from "k6 run --log-format=json"; undefined if it isn't a JSON log line. */
export function parseK6Log(line: string): K6LogEntry | undefined {
    if (!line.startsWith("{")) return undefined;
    try {
        const j = JSON.parse(line);
        if (typeof j?.msg !== "string") return undefined;
        const m = FAIL.exec(j.msg);
        return { level: String(j.level ?? "info"), msg: j.msg, failure: m ? { check: m[1], message: m[2] } : undefined };
    } catch {
        return undefined;
    }
}

/** Adds captured failures to a results file's content; undefined if it isn't an AutoKit record. */
export function attachFailures(text: string, failures: PerfFailure[]): string | undefined {
    const record = parsePerfRecord(text);
    return record ? JSON.stringify({ ...record, failures }) : undefined;
}