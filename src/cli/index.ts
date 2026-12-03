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

program.parseAsync().catch((err: Error) => {
  console.error(`✖ ${err.message.split("\n")[0]}`);
  process.exit(1);
});