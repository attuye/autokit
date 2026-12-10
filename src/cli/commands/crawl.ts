import type { Command } from "commander";

export function registerCrawl(program: Command): void {
    program
        .command("crawl")
        .description("Discover pages by following same-site links, and add them to autokit.ui.json")
        .argument("<url>", "page to start from")
        .option("--max-pages <n>", "stop after this many pages", "20")
        .option("--depth <n>", "how many clicks away from the start page", "2")
        .option("-a, --auth <file>", "session file for pages behind login")
        .option("-c, --config <file>", "config to add the pages to", "autokit.ui.json")
        .option("--scope <path>", "only follow links under this path, e.g. /app", "/")
        .option("--include <regex>", "only add paths matching this pattern")
        .option("--exclude <regex>", "skip paths matching this pattern")
        .option("--dry-run", "only list what was found; don't change the config")
        .option("--headed", "show the browser while crawling")
        .action(async (url: string, opts: {
            maxPages: string; depth: string; auth?: string; config: string; scope: string;
            include?: string; exclude?: string; dryRun?: boolean; headed?: boolean;
        }) => {
            const { crawl } = await import("../../modules/crawl/crawl.js");
            const { mergeIntoConfig } = await import("../../modules/crawl/mergeConfig.js");
            const { readJson } = await import("../../modules/doctor/checks.js");
            const { writeFileSync } = await import("node:fs");

            const origin = new URL(url).origin;
            const result = await crawl(url, {
                maxPages: Number(opts.maxPages),
                maxDepth: Number(opts.depth),
                authFile: opts.auth,
                headed: opts.headed,
                scope: {
                    origin,
                    pathPrefix: opts.scope,
                    include: opts.include ? new RegExp(opts.include) : undefined,
                    exclude: opts.exclude ? new RegExp(opts.exclude) : undefined,
                },
                onPage: (p) => {
                    const similar = p.similar ? `  (+${p.similar} similar)` : "";
                    const login = p.isLogin ? "  [login page]" : "";
                    console.log(`✔ ${p.template.padEnd(28)} · ${String(p.elements).padStart(3)} elements  ${JSON.stringify(p.title)}${login}${similar}`);
                },
            });

            // "+N similar" is only known at the end, so repeat the templates that had siblings
            for (const p of result.pages.filter((x) => x.similar)) console.log(`  ${p.template}: +${p.similar} similar page(s) not visited`);

            const skipped = Object.entries(result.skipped).map(([reason, n]) => `${n} ${reason}`).join(" · ");
            if (skipped) console.log(`\nSkipped: ${skipped}`);
            for (const note of result.notes) console.log(`  ${note}`);

            if (opts.dryRun) {
                console.log(`\n${result.pages.length} page(s) found (dry run: config not changed)`);
                return;
            }
            if (!result.pages.length) {
                console.log("\nNo pages found: nothing to add.");
                return;
            }

            const { config, added } = mergeIntoConfig(readJson(opts.config), result.pages, origin, opts.auth);
            writeFileSync(opts.config, JSON.stringify(config, null, 2) + "\n");
            console.log(added.length
                ? `\n✔ Added ${added.length} page(s) to ${opts.config}: ${added.map((p) => p.name).join(", ")}`
                : `\nAll found pages were already in ${opts.config}.`);
            console.log(`Review ${opts.config}, then run: autokit gen-ui`);
        });
}