import type { Command } from "commander";

export function registerSlow(program: Command): void {
    program
        .command("slow")
        .description("Show the slowest tests from recorded runs")
        .option("-f, --file <path>", "history file", ".autokit/runs.jsonl")
        .option("-n, --top <n>", "how many tests to show", "10")
        .option("--over <seconds>", "only show tests slower than this")
        .option("--json", "output JSON")
        .action(async (opts: { file: string; top: string; over?: string; json?: boolean }) => {
            const { loadRuns } = await import("../../modules/flaky/analyze.js");
            const { slowTests, formatMs } = await import("../../modules/flaky/slow.js");

            const runs = await loadRuns(opts.file);
            const all = slowTests(runs);
            const total = all.reduce((sum, t) => sum + t.medianMs, 0);

            let shown = opts.over ? all.filter((t) => t.medianMs > Number(opts.over) * 1000) : all;
            shown = shown.slice(0, Number(opts.top));

            if (opts.json) {
                console.log(JSON.stringify(shown, null, 2));
                return;
            }

            console.error(`${runs.length} runs · ${all.length} tests · ~${formatMs(total)} total test time (summed, not wall-clock)`);
            if (!shown.length) {
                console.log("✔ No tests above the threshold.");
                return;
            }

            for (const [i, t] of shown.entries()) {
                const where = t.project ? `${t.file}, ${t.project}` : t.file;
                const note = t.neverPassed ? "  ⚠ never passed: time is from timeouts/retries" : "";
                console.log(`${String(i + 1).padStart(2)}. ${formatMs(t.medianMs).padStart(8)}  ${t.title}  (${where})${note}`);
                if (!t.neverPassed && t.maxMs > t.medianMs * 1.5) console.log(`              max ${formatMs(t.maxMs)}: duration varies a lot between runs`);
            }

            const share = total ? Math.round((shown.reduce((s, t) => s + t.medianMs, 0) / total) * 100) : 0;
            console.log(`\nThese ${shown.length} tests take ${share}% of total test time.`);
        });
}