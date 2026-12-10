import type { Command } from "commander";

export function registerGenApi(program: Command): void {
    program
        .command("gen-api")
        .description("Generate Playwright API clients and tests from an OpenAPI spec")
        .argument("<spec>", "OpenAPI file path or URL (JSON or YAML)")
        .option("--list", "only list the operations found")
        .option("-o, --out <dir>", "output folder", "generated/api")
        .option("--base-url-env <name>", "env variable that overrides the base URL")
        .option("--force", "overwrite existing test files")
        .action(async (spec: string, opts: { list?: boolean; out: string; baseUrlEnv?: string; force?: boolean }) => {
            const { loadSpec } = await import("../../modules/api/loader.js");
            const api = await loadSpec(spec);
            console.error(`${api.title} ${api.version} · base URL: ${api.baseUrl || "(not set)"} · ${api.operations.length} operations`);

            // --list: show operations per tag, then the detected lifecycles
            if (opts.list) {
                const tags = [...new Set(api.operations.map((o) => o.tag))];
                for (const tag of tags) {
                    console.log(`\n${tag}`);
                    for (const op of api.operations.filter((o) => o.tag === tag)) {
                        const flags = [op.secured ? "[auth]" : "", op.requestBody ? "[body]" : ""].filter(Boolean).join(" ");
                        const statuses = op.responses.map((r) => r.status).join(", ");
                        console.log(`  ${op.method.toUpperCase().padEnd(7)} ${op.path.padEnd(28)} ${op.id.padEnd(22)} → ${statuses}  ${flags}`);
                    }
                }

                const { detectLifecycles } = await import("../../modules/api/lifecycle.js");
                const lifecycles = detectLifecycles(api);
                if (lifecycles.length) {
                    console.log("\nLifecycles (CRUD chains)");
                    for (const lc of lifecycles) {
                        const chain = [lc.create, lc.read, lc.update, lc.remove].filter(Boolean).map((o) => o!.id).join(" → ");
                        console.log(`  ${lc.resource}: ${chain}  (id field: ${lc.idField})`);
                    }
                }
                return;
            }

            // Generate: clients, schemas and validator (regenerated); tests and lifecycles (kept if they exist)
            const { defaultEnvVar, generateClients } = await import("../../modules/api/clientGen.js");
            const { generateSchemaFiles } = await import("../../modules/api/schemaGen.js");
            const { generateTests } = await import("../../modules/api/testGen.js");
            const { generateLifecycleTests } = await import("../../modules/api/lifecycleGen.js");
            const { writeOutputs } = await import("../../core/writeOutputs.js");

            const envVar = opts.baseUrlEnv ?? defaultEnvVar(api.title);
            console.error(`ℹ Base URL override: set ${envVar} in your environment`);

            await writeOutputs(
                [...generateClients(api, envVar), ...generateSchemaFiles(api), ...generateTests(api), ...generateLifecycleTests(api)],
                opts.out,
                { force: opts.force }
            );
            console.error("ℹ Generated tests need: npm i -D ajv ajv-formats");
        });
}