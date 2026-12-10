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
    .action(
      async (
        spec: string,
        opts: { out: string; baseUrlEnv?: string; force?: boolean; p95?: string; errorRate?: string },
      ) => {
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
          { force: opts.force },
        );
        const { mkdir } = await import("node:fs/promises");
        await mkdir(".autokit/perf", { recursive: true });
        console.log("✔ k6 results will be saved to .autokit/perf (run k6 from this folder)");
        console.error(
          `ℹ Run: k6 run -e ${envVar}=<url> -e PROFILE=smoke|load|stress|spike|soak <script>.ts  (needs k6 v1.0+)`,
        );
        console.error("ℹ Editor types: npm i -D @types/k6");
      },
    );
}
