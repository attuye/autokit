import type { Command } from "commander";

export function registerReport(program: Command): void {
    program
        .command("report")
        .description("Create a shareable HTML report: latest run, analysis, flaky and slow tests")
        .option("-f, --file <path>", "test history", ".autokit/runs.jsonl")
        .option("-o, --out <file>", "where to write the report", ".autokit/report.html")
        .option("--open", "open the report in your browser")
        .option("--perf <dir>", "k6 results folder", ".autokit/perf")
        .action(async (opts: { file: string; out: string; perf: string; open?: boolean }) => {
            const { mkdir, readdir, readFile, writeFile } = await import("node:fs/promises");
            const { basename, dirname, join, resolve } = await import("node:path");
            const { loadRuns } = await import("../../modules/flaky/analyze.js");
            const { readJson } = await import("../../modules/doctor/checks.js");
            const { buildFullReport } = await import("../../modules/report/data.js");
            const { renderReport } = await import("../../modules/report/html.js");


            const { parsePerfRecord } = await import("../../modules/perf/results.js");

            const runs = await loadRuns(opts.file).catch(() => []);
            const perfFiles = (await readdir(opts.perf).catch(() => [] as string[])).filter((f) => f.endsWith(".json"));
            const perf = (await Promise.all(perfFiles.map((f) => readFile(join(opts.perf, f), "utf8").then(parsePerfRecord))))
                .filter((r): r is NonNullable<typeof r> => r !== undefined);
            if (!runs.length && !perf.length) {
                throw new Error(`No results found: ${opts.file} has no test runs and ${opts.perf} has no k6 results. Run your tests with the AutoKit reporter, or a gen-k6 scenario, first.`);
            }

            const project = readJson<{ name?: string }>(join(process.cwd(), "package.json"))?.name ?? basename(process.cwd());
            const file = resolve(opts.out);
            await mkdir(dirname(file), { recursive: true });
            await writeFile(file, renderReport(buildFullReport(runs, project, new Date(), perf)), "utf8");
            console.log(`✔ Report written to ${file}`);

            if (opts.open) {
                const { exec } = await import("node:child_process");
                const cmd = process.platform === "win32" ? `start "" "${file}"` : process.platform === "darwin" ? `open "${file}"` : `xdg-open "${file}"`;
                exec(cmd);
            }
        });
}