import type { Command } from "commander";

export function registerDoctor(program: Command): void {
    program
        .command("doctor")
        .description("Check this project's AutoKit setup and explain how to fix problems")
        .option("--json", "output JSON")
        .action(async (opts: { json?: boolean }) => {
            const { runDoctor } = await import("../../modules/doctor/doctor.js");
            const sections = await runDoctor(process.cwd());
            const all = sections.flatMap((s) => s.results);

            if (opts.json) {
                console.log(JSON.stringify(sections, null, 2));
            } else {
                const icon = { ok: "✔", warn: "⚠", fail: "✖", info: "•" } as const;
                console.log("AutoKit doctor");
                for (const s of sections) {
                    console.log(`\n${s.title}`);
                    for (const r of s.results) {
                        console.log(`  ${icon[r.level]} ${r.title}${r.detail ? `  (${r.detail})` : ""}`);
                        if (r.fix && r.level !== "ok") console.log(`      → ${r.fix}`);
                    }
                }
                const count = (l: string) => all.filter((r) => r.level === l).length;
                console.log(`\n${count("ok")} ok · ${count("warn")} warning(s) · ${count("fail")} problem(s)`);
            }

            if (all.some((r) => r.level === "fail")) process.exitCode = 1;
        });
}