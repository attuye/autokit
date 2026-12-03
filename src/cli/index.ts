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

program.parse();