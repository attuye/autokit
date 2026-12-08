#!/usr/bin/env node
import { Command } from "commander";

const program = new Command();

program
  .name("autokit")
  .description("AddisVerify automation assistant for Playwright suites")
  .version("0.1.0");

program
  .command("ping-ai")
  .description("Check the AI provider is reachable")
  .action(async () => {
    const { getProvider } = await import("../core/aiProvider.js");
    const reply = await getProvider().generate("Reply with just: OK");
    console.log(reply.trim());
  });

program
  .command("gen-po")
  .description("Generate a Playwright page object from a URL")
  .argument("<url>", "page to scan")
  .option("-n, --name <className>", "class name, e.g. LoginPage")
  .option("-o, --out <file>", "write to a file instead of printing")
  .option("--headed", "show the browser while scanning")
  .option("-r, --root <selector>", "only scan inside this CSS selector, e.g. form or main")
  .option("-a, --auth <file>", "session file from 'autokit login'")
  .option("--ai", "use AI to improve names and add flow methods")
  .option("-t, --timeout <ms>", "page load timeout in milliseconds", "60000")
  .action(async (url: string, opts: { name?: string; out?: string; headed?: boolean; root?: string; auth?: string; ai?: boolean; timeout?: string }) => {
    const { generatePageObject } = await import("../modules/page_objects/generate.js");
    const result = await generatePageObject({
      url, className: opts.name, headed: opts.headed, root: opts.root, authFile: opts.auth, ai: opts.ai, timeout: Number(opts.timeout),
    });

    if (opts.out) {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const { dirname } = await import("node:path");
      await mkdir(dirname(opts.out), { recursive: true });
      await writeFile(opts.out, result.code, "utf8");
      console.error(`✔ ${result.className} written to ${opts.out}`);
    } else {
      console.log(result.code);
    }
    for (const w of result.warnings) console.error(`⚠ ${w}`);
    const aiInfo = opts.ai ? ` · AI: ${result.aiRenamed} renamed, ${result.flows} flows` : "";
    console.error(`  ${result.total} elements · ${result.notUnique} need review · ${result.skipped} skipped${aiInfo}`);
  });

program
  .command("login")
  .description("Open a browser, log in manually, and save the session")
  .argument("<url>", "login page of your app")
  .option("-o, --out <file>", "where to save the session", ".autokit/auth.json")
  .action(async (url: string, opts: { out: string }) => {
    const { saveAuthState } = await import("../core/auth.js");
    await saveAuthState(url, opts.out);
    console.error(`✔ Session saved to ${opts.out}`);
  });

program
  .command("flaky")
  .description("Show flaky and failing tests from recorded runs")
  .option("-f, --file <path>", "history file", ".autokit/runs.jsonl")
  .option("--min-runs <n>", "ignore tests with fewer runs", "3")
  .option("--all", "include stable tests")
  .option("--no-group", "list failing tests one by one instead of grouping by cause")
  .option("--json", "output JSON")
  .action(async (opts: { file: string; minRuns: string; all?: boolean; group: boolean; json?: boolean }) => {
    const { loadRuns, analyze } = await import("../modules/flaky/analyze.js");
    const { groupFailures, CATEGORY_LABEL } = await import("../modules/flaky/categorize.js");

    const runs = await loadRuns(opts.file);
    const stats = analyze(runs, Number(opts.minRuns));
    const flaky = stats.filter((s) => s.verdict === "flaky");
    const failing = stats.filter((s) => s.verdict === "failing");
    const stable = stats.filter((s) => s.verdict === "stable");

    if (opts.json) {
      console.log(JSON.stringify(opts.all ? stats : [...flaky, ...failing], null, 2));
      return;
    }

    const where = (s: { file: string; project: string }) => (s.project ? `${s.file}, ${s.project}` : s.file);
    console.error(`${runs.length} runs · ${stats.length} tests analyzed`);
    if (!flaky.length && !failing.length) console.log("✔ No flaky or failing tests.");

    if (flaky.length) {
      console.log(`\nFlaky (${flaky.length})`);
      for (const s of flaky) {
        const tag = s.category !== "other" ? `  [${CATEGORY_LABEL[s.category]}]` : "";
        console.log(`~ ${String(Math.round(s.score * 100)).padStart(3)}%  ${s.title}  (${where(s)})${tag}`);
        console.log(`    runs ${s.runs} · passed ${s.passed} · flaky ${s.flakyRuns} · failed ${s.failed} · flips ${s.flips}`);
        if (s.lastError) console.log(`    last error: ${s.lastError}`);
      }
    }

    if (failing.length && opts.group) {
      const groups = groupFailures(failing);
      console.log(`\nFailing (${failing.length} tests · ${groups.length} causes)`);
      for (const g of groups) {
        const n = `${g.tests.length} test${g.tests.length > 1 ? "s" : ""}`;
        console.log(`✖ ${n} · ${CATEGORY_LABEL[g.category]}${g.file ? ` · ${g.file}` : ""}`);
        if (g.error) console.log(`    ${g.error}`);
        for (const t of g.tests) console.log(`    - ${t.title}${g.file ? "" : `  (${t.file})`}`);
      }
    } else if (failing.length) {
      console.log(`\nFailing (${failing.length})`);
      for (const s of failing) {
        console.log(`✖ ${s.title}  (${where(s)})  [${CATEGORY_LABEL[s.category]}]`);
        if (s.lastError) console.log(`    last error: ${s.lastError}`);
      }
    }

    if (opts.all && stable.length) {
      console.log(`\nStable (${stable.length})`);
      for (const s of stable) console.log(`✔ ${s.title}  (${where(s)})`);
    }
  });

program
  .command("slow")
  .description("Show the slowest tests from recorded runs")
  .option("-f, --file <path>", "history file", ".autokit/runs.jsonl")
  .option("-n, --top <n>", "how many tests to show", "10")
  .option("--over <seconds>", "only show tests slower than this")
  .option("--json", "output JSON")
  .action(async (opts: { file: string; top: string; over?: string; json?: boolean }) => {
    const { loadRuns } = await import("../modules/flaky/analyze.js");
    const { slowTests, formatMs } = await import("../modules/flaky/slow.js");

    const runs = await loadRuns(opts.file);
    const all = slowTests(runs);
    const total = all.reduce((sum, t) => sum + t.medianMs, 0);

    let shown = opts.over ? all.filter((t) => t.medianMs > Number(opts.over) * 1000) : all;
    shown = shown.slice(0, Number(opts.top));

    if (opts.json) {
      console.log(JSON.stringify(shown, null, 2));
      return;
    }

    console.error(`${runs.length} runs · ${all.length} tests · ~${formatMs(total)} total test time (summed, not wall-clock)`);
    if (!shown.length) {
      console.log("✔ No tests above the threshold.");
      return;
    }

    for (const [i, t] of shown.entries()) {
      const where = t.project ? `${t.file}, ${t.project}` : t.file;
      const note = t.neverPassed ? "  ⚠ never passed: time is from timeouts/retries" : "";
      console.log(`${String(i + 1).padStart(2)}. ${formatMs(t.medianMs).padStart(8)}  ${t.title}  (${where})${note}`);
      if (!t.neverPassed && t.maxMs > t.medianMs * 1.5) console.log(`              max ${formatMs(t.maxMs)}: duration varies a lot between runs`);
    }

    const share = total ? Math.round((shown.reduce((s, t) => s + t.medianMs, 0) / total) * 100) : 0;
    console.log(`\nThese ${shown.length} tests take ${share}% of total test time.`);
  });

program
  .command("gen-api")
  .description("Generate Playwright API clients and tests from an OpenAPI spec")
  .argument("<spec>", "OpenAPI file path or URL (JSON or YAML)")
  .option("--list", "only list the operations found")
  .option("-o, --out <dir>", "output folder", "generated/api")
  .option("--base-url-env <name>", "env variable that overrides the base URL")
  .option("--force", "overwrite existing test files")
  .action(async (spec: string, opts: { list?: boolean; out: string; baseUrlEnv?: string; force?: boolean }) => {
    const { loadSpec } = await import("../modules/api/loader.js");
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

      const { detectLifecycles } = await import("../modules/api/lifecycle.js");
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
    const { defaultEnvVar, generateClients } = await import("../modules/api/clientGen.js");
    const { generateSchemaFiles } = await import("../modules/api/schemaGen.js");
    const { generateTests } = await import("../modules/api/testGen.js");
    const { generateLifecycleTests } = await import("../modules/api/lifecycleGen.js");
    const { writeOutputs } = await import("../core/writeOutputs.js");

    const envVar = opts.baseUrlEnv ?? defaultEnvVar(api.title);
    console.error(`ℹ Base URL override: set ${envVar} in your environment`);

    await writeOutputs(
      [...generateClients(api, envVar), ...generateSchemaFiles(api), ...generateTests(api), ...generateLifecycleTests(api)],
      opts.out,
      { force: opts.force }
    );
    console.error("ℹ Generated tests need: npm i -D ajv ajv-formats");
  });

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
  .action(async (opts: {
    config: string; out: string; only?: string; new?: boolean;
    ai?: boolean; force?: boolean; freshNames?: boolean; headed?: boolean;
  }) => {
    const { existsSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { loadUiConfig } = await import("../modules/ui/config.js");
    const { generateUi } = await import("../modules/ui/generateUi.js");
    const { generateFixtures } = await import("../modules/ui/fixturesGen.js");
    const { generateSpecs } = await import("../modules/ui/specGen.js");
    const { buildFingerprints, readFingerprints, FINGERPRINTS_PATH } = await import("../modules/ui/fingerprints.js");
    const { writeOutputs } = await import("../core/writeOutputs.js");

    const allPages = await loadUiConfig(opts.config, { ai: opts.ai });
    const pageObjectPath = (name: string) => join(opts.out, "pages", `${name}.ts`);

    // 1. Which pages to scan in this run
    let pages = allPages;
    if (opts.only) {
      const wanted = opts.only.split(",").map((s) => s.trim()).filter(Boolean);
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
    const withPageObject = allPages.map((p) => p.name).filter((n) => generated.has(n) || existsSync(pageObjectPath(n)));
    const fixtures = generateFixtures(withPageObject);
    if (fixtures) files.push(fixtures);
    const specs = generateSpecs(outcomes);
    files.push(...specs);
    files.push(buildFingerprints(outcomes, existing, allPages.map((p) => p.name)));

    await writeOutputs(files, opts.out, { force: opts.force });

    // 4. Summary
    console.error("");
    for (const o of outcomes) {
      if (o.error) {
        console.error(`✖ ${o.page.name}  ${o.page.url}\n    ${o.error}`);
        continue;
      }
      const r = o.result!;
      const ai = o.page.ai ? ` · AI: ${r.aiRenamed} renamed, ${r.flows} flows` : "";
      const keptNames = r.stableNames ? ` · ${r.stableNames} name(s) kept` : "";
      console.error(`✔ ${o.page.name}  ${r.total} elements · ${r.notUnique} need review${ai}${keptNames}`);
      for (const w of r.warnings) console.error(`    ⚠ ${w}`);
    }

    const failed = outcomes.filter((o) => o.error);
    const missing = failed.filter((o) => !existsSync(pageObjectPath(o.page.name)));
    if (missing.length) {
      console.error(`⚠ No page object for ${missing.map((o) => o.page.name).join(", ")}: specs using it won't compile.`);
    } else if (failed.length) {
      console.error("ℹ Failed pages keep their previous page object.");
    }
    console.error(`\n${generated.size} page object(s)${fixtures ? " + fixtures.ts" : ""} + ${specs.length} spec(s) → ${opts.out}${failed.length ? ` · ${failed.length} failed` : ""}`);
    if (failed.length) process.exitCode = 1;
  });

program
  .command("gen-k6")
  .description("Generate k6 performance scripts from an OpenAPI spec")
  .argument("<spec>", "OpenAPI file path or URL (JSON or YAML)")
  .option("-o, --out <dir>", "output folder", "perf")
  .option("--base-url-env <name>", "env variable that overrides the base URL")
  .option("--force", "overwrite existing scenario files")
  .option("--p95 <ms>", "default p95 response time budget in ms", "500")
  .option("--error-rate <rate>", "default max error rate (0.01 = 1%)", "0.01")
  .action(async (spec: string, opts: { out: string; baseUrlEnv?: string; force?: boolean, p95?: string, errorRate?: string }) => {
    const { loadSpec } = await import("../modules/api/loader.js");
    const { defaultEnvVar } = await import("../modules/api/clientGen.js");
    const { generateK6Client } = await import("../modules/perf/k6ClientGen.js");
    const { generateK6Scenarios } = await import("../modules/perf/k6ScenarioGen.js");
    const { generateK6Checks } = await import("../modules/perf/k6ChecksGen.js");
    const { writeOutputs } = await import("../core/writeOutputs.js");
    const budget = { p95Ms: Number(opts.p95), errorRate: Number(opts.errorRate) };

    const api = await loadSpec(spec);
    const envVar = opts.baseUrlEnv ?? defaultEnvVar(api.title);
    console.error(`${api.title} ${api.version} · ${api.operations.length} operations`);

    await writeOutputs(
      [...generateK6Client(api, envVar, budget), generateK6Checks(api), ...generateK6Scenarios(api)],
      opts.out,
      { force: opts.force }
    );
    const { mkdir } = await import("node:fs/promises");
    await mkdir(".autokit/perf", { recursive: true });
    console.log("✔ k6 results will be saved to .autokit/perf (run k6 from this folder)");
    console.error(`ℹ Run: k6 run -e ${envVar}=<url> -e PROFILE=smoke|load|stress|spike|soak <script>.ts  (needs k6 v1.0+)`);
    console.error("ℹ Editor types: npm i -D @types/k6");
  });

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
    const { loadRuns } = await import("../modules/flaky/analyze.js");
    const { readFingerprints } = await import("../modules/ui/fingerprints.js");
    const { findBrokenLocators } = await import("../modules/heal/broken.js");
    const { healAll } = await import("../modules/heal/heal.js");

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
      const { applyFixes } = await import("../modules/heal/apply.js");
      const { applied, failed } = await applyFixes(results, fp, opts.fingerprints);
      console.log("");
      for (const a of applied) console.log(`✔ applied ${a}`);
      for (const f of failed) console.log(`✖ could not apply ${f}`);
      if (!applied.length && !failed.length) console.log("Nothing to apply: only proposed fixes are written.");
    } else if (results.some((r) => r.status === "proposed")) {
      console.log("\nRun again with --apply to write the proposed fixes.");
    }
  });

program
  .command("doctor")
  .description("Check this project's AutoKit setup and explain how to fix problems")
  .option("--json", "output JSON")
  .action(async (opts: { json?: boolean }) => {
    const { runDoctor } = await import("../modules/doctor/doctor.js");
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

program
  .command("init")
  .description("Set up AutoKit in this project: config, reporter, .gitignore and session")
  .option("--yes", "no questions: use the flags and defaults")
  .option("--base-url <url>", "base URL of the app under test")
  .option("--pages <paths>", "comma-separated page paths, e.g. /dashboard,/settings")
  .option("--login-path <path>", "login page path (means the app needs a login)")
  .option("--ai", "use local AI for names and flows")
  .option("--force", "overwrite an existing autokit.ui.json")
  .action(async (opts: { yes?: boolean; baseUrl?: string; pages?: string; loginPath?: string; ai?: boolean; force?: boolean }) => {
    const { runInit } = await import("../modules/init/init.js");
    await runInit({ ...opts, cwd: process.cwd() });
  });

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
    const { crawl } = await import("../modules/crawl/crawl.js");
    const { mergeIntoConfig } = await import("../modules/crawl/mergeConfig.js");
    const { readJson } = await import("../modules/doctor/checks.js");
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

program
  .command("analyze")
  .description("Find patterns across the failures of the latest test run")
  .option("-f, --file <path>", "test history", ".autokit/runs.jsonl")
  .option("--json", "output JSON")
  .action(async (opts: { file: string; json?: boolean }) => {
    const { loadRuns } = await import("../modules/flaky/analyze.js");
    const { analyzeRun, unexplained } = await import("../modules/analyze/patterns.js");

    const runs = await loadRuns(opts.file);
    const run = runs[runs.length - 1];
    if (!run) throw new Error(`No runs in ${opts.file}`);
    const previous = runs.length > 1 ? runs[runs.length - 2] : undefined;

    const findings = analyzeRun(run, previous);
    const rest = unexplained(run, findings);
    if (opts.json) {
      console.log(JSON.stringify({ run: run.startedAt, findings, unexplained: rest.map((t) => t.key) }, null, 2));
      return;
    }

    const failed = run.tests.filter((t) => t.outcome === "unexpected").length;
    const passed = run.tests.filter((t) => t.outcome === "expected" || t.outcome === "flaky").length;
    console.log(`Latest run: ${new Date(run.startedAt).toLocaleString()} · ${run.tests.length} tests · ${failed} failed · ${passed} passed`);
    if (!failed && !findings.length) {
      console.log("\n✔ No failures in the latest run.");
      return;
    }

    const icon = { high: "✖", medium: "⚠", info: "ℹ" } as const;
    const byKey = new Map(run.tests.map((t) => [t.key, t]));
    for (const f of findings) {
      console.log(`\n${icon[f.severity]} ${f.title}`);
      console.log(`    ${f.evidence}`);
      if (f.advice) console.log(`    → ${f.advice}`);
      if (f.tests.length > 1 && !f.title.startsWith("New failures")) {
        const names = f.tests.slice(0, 3).map((k) => `${byKey.get(k)?.title} (${byKey.get(k)?.file})`).join(", ");
        console.log(`    tests: ${names}${f.tests.length > 3 ? `, +${f.tests.length - 3} more` : ""}`);
      }
    }
    if (failed) console.log(`\n${rest.length} failure(s) not explained by a pattern${rest.length ? ": see autokit flaky, or the test report" : ""}`);
  });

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
    const { loadRuns } = await import("../modules/flaky/analyze.js");
    const { readJson } = await import("../modules/doctor/checks.js");
    const { buildFullReport } = await import("../modules/report/data.js");
    const { renderReport } = await import("../modules/report/html.js");


    const { parsePerfRecord } = await import("../modules/perf/results.js");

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
    const { attachFailures, parseK6Log } = await import("../modules/perf/capture.js");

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

program.parseAsync().catch((err: Error) => {
  console.error(`✖ ${err.message.split("\n")[0]}`);
  process.exit(1);
});