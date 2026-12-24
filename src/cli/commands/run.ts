import type { Command } from "commander";

// --team a,b and --team a --team b both give ["a", "b"]
const list = (value: string, previous: string[] = []) => [
  ...previous,
  ...value
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean),
];

export function registerRun(program: Command): void {
  program
    .command("run")
    .description("Run a QA platform's tests by product, module or team, or only what a change affects")
    .argument("[playwrightArgs...]", "passed on to Playwright, after --: autokit run --team a -- --headed")
    .option("--product <names>", "only these products (comma-separated, or repeat the option)", list)
    .option("--module <names>", "only these modules", list)
    .option("--team <names>", "only modules these teams own", list)
    .option("--affected", "only modules that files changed since --base can affect")
    .option("--base <ref>", "what --affected compares with", "origin/main")
    .option("--list", "print the modules that would run, and run nothing")
    .action(
      async (
        playwrightArgs: string[],
        opts: {
          product?: string[];
          module?: string[];
          team?: string[];
          affected?: boolean;
          base: string;
          list?: boolean;
        },
      ) => {
        const { runPlatform } = await import("../../modules/platform/run.js");
        process.exitCode = await runPlatform({
          cwd: process.cwd(),
          products: opts.product,
          modules: opts.module,
          teams: opts.team,
          affected: opts.affected,
          base: opts.base,
          list: opts.list,
          playwrightArgs,
        });
      },
    );
}
