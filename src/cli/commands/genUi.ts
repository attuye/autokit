import type { Command } from "commander";
import { plural } from "../../core/text.js";

export function registerGenUi(program: Command): void {
  program
    .command("gen-ui")
    .description("Generate page objects, fixtures, specs and fingerprints for many pages from a config file")
    .option("-c, --config <file>", "UI config file", "autokit.ui.json")
    .option("-o, --out <dir>", "output folder", "tests/ui")
    .option("--only <names>", "only these pages, comma-separated, e.g. LoginPage,SecurePage")
    .option("--new", "only pages that don't have a page object yet")
    .option("--ai", "use AI for every page (overrides the config)")
    .option("--force", "overwrite existing spec files")
    .option("--fresh-names", "ignore previous names and name every element from scratch")
    .option("--headed", "show the browser while scanning")
    .action(
      async (opts: {
        config: string;
        out: string;
        only?: string;
        new?: boolean;
        ai?: boolean;
        force?: boolean;
        freshNames?: boolean;
        headed?: boolean;
      }) => {
        const { existsSync } = await import("node:fs");
        const { join } = await import("node:path");
        const { loadUiConfig } = await import("../../modules/ui/config.js");
        const { generateUi } = await import("../../modules/ui/generateUi.js");
        const { generateFixtures } = await import("../../modules/ui/fixturesGen.js");
        const { generateSpecs, missingNameWarnings, staleAuthWarnings } = await import("../../modules/ui/specGen.js");
        const { aiSummary } = await import("../../modules/page_objects/generate.js");
        const { buildFingerprints, readFingerprints, FINGERPRINTS_PATH } =
          await import("../../modules/ui/fingerprints.js");
        const { writeOutputs } = await import("../../core/writeOutputs.js");

        const allPages = await loadUiConfig(opts.config, { ai: opts.ai });
        const pageObjectPath = (name: string) => join(opts.out, "pages", `${name}.ts`);

        // 1. Which pages to scan in this run
        let pages = allPages;
        if (opts.only) {
          const wanted = opts.only
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const unknown = wanted.filter((w) => !allPages.some((p) => p.name === w));
          if (unknown.length) throw new Error(`Not in ${opts.config}: ${unknown.join(", ")}`);
          pages = allPages.filter((p) => wanted.includes(p.name));
        }
        if (opts.new) pages = pages.filter((p) => !existsSync(pageObjectPath(p.name)));
        if (!pages.length) {
          console.error("Nothing to generate: every selected page already has a page object.");
          return;
        }
        if (pages.length < allPages.length) console.error(`Scanning ${pages.length} of ${allPages.length} page(s)`);

        // 2. Scan
        const existing = await readFingerprints(join(opts.out, FINGERPRINTS_PATH));
        const { files, outcomes } = await generateUi(pages, {
          headed: opts.headed,
          previous: opts.freshNames ? undefined : existing,
        });

        // 3. Fixtures, specs, fingerprints
        const generated = new Set(outcomes.filter((o) => o.result).map((o) => o.page.name));
        const withPageObject = allPages
          .map((p) => p.name)
          .filter((n) => generated.has(n) || existsSync(pageObjectPath(n)));
        const fixtures = generateFixtures(withPageObject);
        if (fixtures) files.push(fixtures);
        const specs = generateSpecs(outcomes);
        files.push(...specs);
        files.push(
          buildFingerprints(
            outcomes,
            existing,
            allPages.map((p) => p.name),
          ),
        );

        // Kept specs that no longer match: checked before --force would rewrite them
        const stale = opts.force
          ? []
          : [...staleAuthWarnings(outcomes, opts.out), ...missingNameWarnings(outcomes, opts.out)];
        await writeOutputs(files, opts.out, { force: opts.force });
        for (const w of stale) console.error(`    ⚠ ${w}`);

        // 4. Summary
        console.error("");
        for (const o of outcomes) {
          if (o.error) {
            console.error(`✖ ${o.page.name}  ${o.page.url}\n    ${o.error}`);
            continue;
          }
          const r = o.result!;
          const ai = o.page.ai ? aiSummary(r) : "";
          const keptNames = r.stableNames ? ` · ${r.stableNames} name(s) kept` : "";

          console.error(
            `✔ ${o.page.name}  ${r.total} ${plural(r.total, "element")} · ${r.notUnique} need review${ai}${keptNames}`,
          );
          for (const w of r.warnings) console.error(`    ⚠ ${w}`);
        }

        const failed = outcomes.filter((o) => o.error);
        const missing = failed.filter((o) => !existsSync(pageObjectPath(o.page.name)));
        if (missing.length) {
          console.error(
            `⚠ No page object for ${missing.map((o) => o.page.name).join(", ")}: specs using it won't compile.`,
          );
        } else if (failed.length) {
          console.error("ℹ Failed pages keep their previous page object.");
        }
        console.error(
          `\n${generated.size} page object(s)${fixtures ? " + fixtures.ts" : ""} + ${specs.length} spec(s) → ${opts.out}${failed.length ? ` · ${failed.length} failed` : ""}`,
        );
        if (failed.length) process.exitCode = 1;
      },
    );
}
