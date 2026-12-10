import type { Command } from "commander";

export function registerPerf(program: Command): void {
    program
        .command("perf")
        .description("Run a k6 script and save the API's failing responses with its results (k6 options go after the script)")
        .argument("<script>", "k6 script, e.g. perf/scenarios/pet.ts")
        .argument("[k6args...]", "k6 run options, e.g. -e PROFILE=smoke")
        .allowUnknownOption()
        .action(async () => {
            const { spawn } = await import("node:child_process");
            const { readdir, readFile, stat, writeFile } = await import("node:fs/promises");
            const { join } = await import("node:path");
            const { createInterface } = await import("node:readline");
            const { attachFailures, parseK6Log } = await import("../../modules/perf/capture.js");

            // Everything after "perf" goes to k6 unchanged: the script and options like -e NAME=value
            const args = process.argv.slice(process.argv.indexOf("perf") + 1);
            const dir = ".autokit/perf";
            const started = Date.now();
            const failures = new Map<string, string>();

            const child = spawn("k6", ["run", "--log-format=json", ...args], { stdio: ["inherit", "inherit", "pipe"] });
            createInterface({ input: child.stderr! }).on("line", (line) => {
                const entry = parseK6Log(line);
                if (!entry) return void process.stderr.write(line + "\n");
                process.stderr.write(`${entry.level.toUpperCase()} ${entry.msg}\n`);
                if (entry.failure && !failures.has(entry.failure.check)) failures.set(entry.failure.check, entry.failure.message);
            });
            const code = await new Promise<number>((resolve, reject) => {
                child.on("error", (e: NodeJS.ErrnoException) =>
                    reject(e.code === "ENOENT" ? new Error("k6 not found. Install it from https://grafana.com/docs/k6/latest/set-up/install-k6/") : e));
                child.on("close", (c) => resolve(c ?? 1));
            });

            // The results file this run wrote: the newest one changed since we started
            let newest: { file: string; mtime: number } | undefined;
            for (const f of (await readdir(dir).catch(() => [] as string[])).filter((n) => n.endsWith(".json"))) {
                const mtime = (await stat(join(dir, f))).mtimeMs;
                if (mtime >= started && (!newest || mtime > newest.mtime)) newest = { file: join(dir, f), mtime };
            }
            if (!newest) {
                console.log("ℹ No results file was written: does the script export handleSummary, and does .autokit/perf exist?");
            } else if (failures.size) {
                const updated = attachFailures(await readFile(newest.file, "utf8"), [...failures].map(([check, message]) => ({ check, message })));
                if (updated) await writeFile(newest.file, updated, "utf8");
                console.log(`✔ ${failures.size} failing check(s) captured in ${newest.file}`);
            }
            process.exitCode = code;
        });
}