import type { Command } from "commander";

export function registerGenK6(program: Command): void {
    program
        .command("gen-k6")
        .description("Generate k6 performance scripts from an OpenAPI spec")
        .argument("<spec>", "OpenAPI file path or URL (JSON or YAML)")
        .option("-o, --out <dir>", "output folder", "perf")
        .option("--base-url-env <name>", "env variable that overrides the base URL")
        .option("--force", "overwrite existing scenario files")
        .option("--p95 <ms>", "default p95 response time budget in ms", "500")
        .option("--error-rate <rate>", "default max error rate (0.01 = 1%)", "0.01")
        .action(async (spec: string, opts: { out: string; baseUrlEnv?: string; force?: boolean, p95?: string, errorRate?: string }) => {
            const { loadSpec } = await import("../../modules/api/loader.js");
            const { defaultEnvVar } = await import("../../modules/api/clientGen.js");
            const { generateK6Client } = await import("../../modules/perf/k6ClientGen.js");
            const { generateK6Scenarios } = await import("../../modules/perf/k6ScenarioGen.js");
            const { generateK6Checks } = await import("../../modules/perf/k6ChecksGen.js");
            const { writeOutputs } = await import("../../core/writeOutputs.js");
            const budget = { p95Ms: Number(opts.p95), errorRate: Number(opts.errorRate) };

            const api = await loadSpec(spec);
            const envVar = opts.baseUrlEnv ?? defaultEnvVar(api.title);
            console.error(`${api.title} ${api.version} · ${api.operations.length} operations`);

            await writeOutputs(
                [...generateK6Client(api, envVar, budget), generateK6Checks(api), ...generateK6Scenarios(api)],
                opts.out,
                { force: opts.force }
            );
            const { mkdir } = await import("node:fs/promises");
            await mkdir(".autokit/perf", { recursive: true });
            console.log("✔ k6 results will be saved to .autokit/perf (run k6 from this folder)");
            console.error(`ℹ Run: k6 run -e ${envVar}=<url> -e PROFILE=smoke|load|stress|spike|soak <script>.ts  (needs k6 v1.0+)`);
            console.error("ℹ Editor types: npm i -D @types/k6");
        });

    program
        .command("heal")
        .description("Find and fix locators broken by UI changes")
        .option("-f, --file <path>", "test history", ".autokit/runs.jsonl")
        .option("--fingerprints <path>", "fingerprints written by gen-ui", "tests/ui/pages/fingerprints.json")
        .option("-a, --auth <file>", "session file for pages behind login", ".autokit/auth.json")
        .option("--min-confidence <n>", "propose a fix at or above this confidence", "0.6")
        .option("--review-confidence <n>", "below this, report no match", "0.4")
        .option("--headed", "show the browser while matching")
        .option("--apply", "write proposed fixes to the page objects and fingerprints.json")
        .option("--ai", "let the local AI break ties between close candidates")
        .action(async (opts: {
            file: string; fingerprints: string; auth: string;
            minConfidence: string; reviewConfidence: string;
            headed?: boolean; apply?: boolean; ai?: boolean;
        }) => {
            const { loadRuns } = await import("../../modules/flaky/analyze.js");
            const { readFingerprints } = await import("../../modules/ui/fingerprints.js");
            const { findBrokenLocators } = await import("../../modules/heal/broken.js");
            const { healAll } = await import("../../modules/heal/heal.js");

            // 1. What broke in the latest run?
            const runs = await loadRuns(opts.file);
            const last = runs[runs.length - 1];
            if (!last) throw new Error(`No runs in ${opts.file}`);
            const fp = await readFingerprints(opts.fingerprints);
            if (!fp) throw new Error(`No fingerprints at ${opts.fingerprints}. Run "autokit gen-ui" first, or pass --fingerprints.`);

            const broken = findBrokenLocators(last, fp);
            console.error(`Latest run: ${last.startedAt} · ${broken.length} broken locator(s)`);
            if (!broken.length) {
                console.log("✔ No locator failures in the latest run.");
                return;
            }

            // 2. Locators we can't map to a page object are listed, never touched
            for (const b of broken.filter((x) => !x.owners.length)) {
                console.log(`• skipped ${b.locator}`);
                console.log(`    not in fingerprints.json: written by hand, or the page objects changed since this run (rerun the tests)`);
            }

            // 3. Match each broken property against the live page
            const results = await healAll(broken.filter((b) => b.owners.length), fp, {
                authFile: opts.auth,
                minConfidence: Number(opts.minConfidence),
                reviewConfidence: Number(opts.reviewConfidence),
                headed: opts.headed,
                ai: opts.ai,
            });

            // 4. Report
            for (const r of results) {
                const name = `${r.page}.${r.prop}`;
                const pct = r.best ? `${Math.round(r.best.confidence * 100)}%` : "";

                if (r.status === "proposed" || r.status === "review") {
                    const by = r.aiReason ? " (chosen by AI)" : "";
                    console.log(r.status === "proposed"
                        ? `\n✔ ${name}   confidence ${pct}${by}`
                        : `\n? ${name}   needs review · confidence ${pct}${by}`);
                    console.log(`    broken: ${r.oldLocator}`);
                    console.log(`    fix:    ${r.newLocator}`);
                    if (r.best!.matched.length) console.log(`    same: ${r.best!.matched.join(", ")}`);
                    if (r.best!.changed.length) console.log(`    changed: ${r.best!.changed.join("; ")}`);
                    if (r.aiReason) console.log(`    ai: ${r.aiReason}`);
                    if (r.message) console.log(`    note: ${r.message}`);
                } else if (r.status === "no-match") {
                    console.log(`\n✖ ${name}   no confident match${pct ? ` (closest: ${pct})` : ""}`);
                    console.log(`    broken: ${r.oldLocator}`);
                    if (r.aiReason) console.log(`    ai: ${r.aiReason}`);
                    console.log(`    ${r.message ?? "The element seems to be gone: possibly a real change or bug. Not healed."}`);
                } else if (r.status === "still-works") {
                    console.log(`\n• ${name}   ${r.message}`);
                } else {
                    console.log(`\n✖ ${name}   ${r.message}`);
                }
            }

            // 5. Apply proposed fixes, if asked
            if (opts.apply) {
                const { applyFixes } = await import("../../modules/heal/apply.js");
                const { applied, failed } = await applyFixes(results, fp, opts.fingerprints);
                console.log("");
                for (const a of applied) console.log(`✔ applied ${a}`);
                for (const f of failed) console.log(`✖ could not apply ${f}`);
                if (!applied.length && !failed.length) console.log("Nothing to apply: only proposed fixes are written.");
            } else if (results.some((r) => r.status === "proposed")) {
                console.log("\nRun again with --apply to write the proposed fixes.");
            }
        });
}