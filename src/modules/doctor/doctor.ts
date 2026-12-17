import { join, resolve } from "node:path";
import {
  checkAjv,
  checkChromium,
  checkGitignore,
  checkHistory,
  checkInstall,
  checkK6,
  checkK6Types,
  checkNode,
  checkNodeTypes,
  checkOllama,
  checkPlaywrightConfig,
  checkPlaywrightTest,
  checkSession,
  checkUiConfig,
  readJson,
  type CheckResult,
  checkApiBaseUrls,
} from "./checks.js";

export interface Section {
  title: string;
  results: CheckResult[];
}

export async function runDoctor(cwd: string): Promise<Section[]> {
  const pkg = readJson<{ name?: string }>(join(cwd, "package.json"));
  const ui = await checkUiConfig(cwd);

  // Sessions: every file the config uses, plus the default one
  const defaultSession = resolve(cwd, ".autokit", "auth.json");
  const sessionFiles = [...new Set([...ui.authFiles, defaultSession])];
  const sessions = sessionFiles.map((f) => checkSession(cwd, f, ui.authFiles.includes(f)));

  return [
    {
      title: "Setup",
      results: [
        checkNode(),
        ...checkInstall(cwd, pkg),
        checkPlaywrightTest(cwd),
        checkNodeTypes(cwd),
        await checkChromium(),
      ].filter((r): r is CheckResult => !!r),
    },
    { title: "Playwright config", results: checkPlaywrightConfig(cwd) },
    {
      title: "Project files",
      results: [checkGitignore(cwd), ui.result, ...sessions, checkHistory(cwd), ...checkApiBaseUrls(cwd)],
    },
    {
      title: "Optional tools",
      results: [await checkOllama(), checkK6(), checkAjv(cwd), checkK6Types(cwd)].filter((r): r is CheckResult => !!r),
    },
  ];
}
