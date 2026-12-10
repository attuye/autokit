import type { Command } from "commander";

export function registerFlaky(program: Command): void {
    program
        .command("flaky")
        .description("Show flaky and failing tests from recorded runs")
        .option("-f, --file <path>", "history file", ".autokit/runs.jsonl")
        .option("--min-runs <n>", "ignore tests with fewer runs", "3")
        .option("--all", "include stable tests")
        .option("--no-group", "list failing tests one by one instead of grouping by cause")
        .option("--json", "output JSON")
        .action(async (opts: { file: string; minRuns: string; all?: boolean; group: boolean; json?: boolean }) => {
            const { loadRuns, analyze } = await import("../../modules/flaky/analyze.js");
            const { groupFailures, CATEGORY_LABEL } = await import("../../modules/flaky/categorize.js");

            const runs = await loadRuns(opts.file);
            const stats = analyze(runs, Number(opts.minRuns));
            const flaky = stats.filter((s) => s.verdict === "flaky");
            const failing = stats.filter((s) => s.verdict === "failing");
            const stable = stats.filter((s) => s.verdict === "stable");

            if (opts.json) {
                console.log(JSON.stringify(opts.all ? stats : [...flaky, ...failing], null, 2));
                return;
            }

            const where = (s: { file: string; project: string }) => (s.project ? `${s.file}, ${s.project}` : s.file);
            console.error(`${runs.length} runs · ${stats.length} tests analyzed`);
            if (!flaky.length && !failing.length) console.log("✔ No flaky or failing tests.");

            if (flaky.length) {
                console.log(`\nFlaky (${flaky.length})`);
                for (const s of flaky) {
                    const tag = s.category !== "other" ? `  [${CATEGORY_LABEL[s.category]}]` : "";
                    console.log(`~ ${String(Math.round(s.score * 100)).padStart(3)}%  ${s.title}  (${where(s)})${tag}`);
                    console.log(`    runs ${s.runs} · passed ${s.passed} · flaky ${s.flakyRuns} · failed ${s.failed} · flips ${s.flips}`);
                    if (s.lastError) console.log(`    last error: ${s.lastError}`);
                }
            }

            if (failing.length && opts.group) {
                const groups = groupFailures(failing);
                console.log(`\nFailing (${failing.length} tests · ${groups.length} causes)`);
                for (const g of groups) {
                    const n = `${g.tests.length} test${g.tests.length > 1 ? "s" : ""}`;
                    console.log(`✖ ${n} · ${CATEGORY_LABEL[g.category]}${g.file ? ` · ${g.file}` : ""}`);
                    if (g.error) console.log(`    ${g.error}`);
                    for (const t of g.tests) console.log(`    - ${t.title}${g.file ? "" : `  (${t.file})`}`);
                }
            } else if (failing.length) {
                console.log(`\nFailing (${failing.length})`);
                for (const s of failing) {
                    console.log(`✖ ${s.title}  (${where(s)})  [${CATEGORY_LABEL[s.category]}]`);
                    if (s.lastError) console.log(`    last error: ${s.lastError}`);
                }
            }

            if (opts.all && stable.length) {
                console.log(`\nStable (${stable.length})`);
                for (const s of stable) console.log(`✔ ${s.title}  (${where(s)})`);
            }
        });
}