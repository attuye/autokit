import type { Command } from "commander";

export function registerSync(program: Command): void {
    program
        .command("sync")
        .description("Regenerate a QA platform's .github/CODEOWNERS from autokit.platform.json")
        .option("--check", "change nothing; fail if CODEOWNERS is missing or out of date (for CI)")
        .option("--force", "replace a CODEOWNERS that AutoKit did not write")
        .action(async (opts: { check?: boolean; force?: boolean }) => {
            const { runSync } = await import("../../modules/platform/sync.js");
            await runSync({ cwd: process.cwd(), ...opts });
        });
}