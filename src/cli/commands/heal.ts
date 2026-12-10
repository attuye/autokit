import type { Command } from "commander";

export function registerHeal(program: Command): void {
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