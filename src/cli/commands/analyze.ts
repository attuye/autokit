import type { Command } from "commander";

export function registerAnalyze(program: Command): void {
    program
        .command("analyze")
        .description("Find patterns across the failures of the latest test run")
        .option("-f, --file <path>", "test history", ".autokit/runs.jsonl")
        .option("--json", "output JSON")
        .action(async (opts: { file: string; json?: boolean }) => {
            const { loadRuns } = await import("../../modules/flaky/analyze.js");
            const { analyzeRun, unexplained } = await import("../../modules/analyze/patterns.js");

            const runs = await loadRuns(opts.file);
            const run = runs[runs.length - 1];
            if (!run) throw new Error(`No runs in ${opts.file}`);
            const previous = runs.length > 1 ? runs[runs.length - 2] : undefined;

            const findings = analyzeRun(run, previous);
            const rest = unexplained(run, findings);
            if (opts.json) {
                console.log(JSON.stringify({ run: run.startedAt, findings, unexplained: rest.map((t) => t.key) }, null, 2));
                return;
            }

            const failed = run.tests.filter((t) => t.outcome === "unexpected").length;
            const passed = run.tests.filter((t) => t.outcome === "expected" || t.outcome === "flaky").length;
            console.log(`Latest run: ${new Date(run.startedAt).toLocaleString()} · ${run.tests.length} tests · ${failed} failed · ${passed} passed`);
            if (!failed && !findings.length) {
                console.log("\n✔ No failures in the latest run.");
                return;
            }

            const icon = { high: "✖", medium: "⚠", info: "ℹ" } as const;
            const byKey = new Map(run.tests.map((t) => [t.key, t]));
            for (const f of findings) {
                console.log(`\n${icon[f.severity]} ${f.title}`);
                console.log(`    ${f.evidence}`);
                if (f.advice) console.log(`    → ${f.advice}`);
                if (f.tests.length > 1 && !f.title.startsWith("New failures")) {
                    const names = f.tests.slice(0, 3).map((k) => `${byKey.get(k)?.title} (${byKey.get(k)?.file})`).join(", ");
                    console.log(`    tests: ${names}${f.tests.length > 3 ? `, +${f.tests.length - 3} more` : ""}`);
                }
            }
            if (failed) console.log(`\n${rest.length} failure(s) not explained by a pattern${rest.length ? ": see autokit flaky, or the test report" : ""}`);
        });

}