import { Command } from "commander";
import { autokitVersion } from "../core/version.js";

import { registerInit } from "./commands/init.js";
import { registerAdd } from "./commands/add.js";
import { registerSync } from "./commands/sync.js";
import { registerRun } from "./commands/run.js";
import { registerDoctor } from "./commands/doctor.js";
import { registerLogin } from "./commands/login.js";
import { registerPingAi } from "./commands/pingAi.js";

import { registerGenPo } from "./commands/genPo.js";
import { registerCrawl } from "./commands/crawl.js";
import { registerGenUi } from "./commands/genUi.js";

import { registerGenApi } from "./commands/genApi.js";
import { registerGenK6 } from "./commands/genK6.js";
import { registerPerf } from "./commands/perf.js";

import { registerFlaky } from "./commands/flaky.js";
import { registerSlow } from "./commands/slow.js";
import { registerAnalyze } from "./commands/analyze.js";
import { registerHeal } from "./commands/heal.js";
import { registerReport } from "./commands/report.js";

export function buildProgram(): Command {
  const program = new Command();
  program.name("autokit").description("Automation assistant for Playwright suites").version(autokitVersion);

  // Setup
  registerInit(program);
  registerAdd(program);
  registerSync(program);
  registerRun(program);
  registerDoctor(program);
  registerLogin(program);
  registerPingAi(program);
  // UI
  registerGenPo(program);
  registerCrawl(program);
  registerGenUi(program);
  // API and performance
  registerGenApi(program);
  registerGenK6(program);
  registerPerf(program);
  // Results
  registerFlaky(program);
  registerSlow(program);
  registerAnalyze(program);
  registerHeal(program);
  registerReport(program);

  return program;
}
