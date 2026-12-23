import { join, resolve } from "node:path";
import { findPlatformRoot } from "../platform/config.js";
import { platformChecks } from "../platform/doctor.js";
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

export interface DoctorOptions {
  platformOnly?: boolean; // doctor --platform: only the platform checks, e.g. in CI before browsers are installed
}

function platformRootOf(cwd: string): string | undefined {
  try {
    return findPlatformRoot(cwd);
  } catch {
    return undefined;
  }
}

// export async function runDoctor(cwd: string): Promise<Section[]> {
export async function runDoctor(cwd: string, options: DoctorOptions = {}): Promise<Section[]> {
  const root = platformRootOf(cwd);
  if (options.platformOnly) {
    if (!root)
      throw new Error(`doctor --platform needs a QA platform: no autokit.platform.json in this folder or any parent`);
    return [{ title: "Platform", results: await platformChecks(root) }];
  }
  if (root) return platformDoctor(root);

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

// In a QA platform: checked from its root wherever doctor runs. The single-project checks for gen-ui sessions and
// the Playwright config do not apply there; the Platform section checks the root config instead.
async function platformDoctor(root: string): Promise<Section[]> {
  const pkg = readJson<{ name?: string }>(join(root, "package.json"));
  return [
    {
      title: "Setup",
      results: [
        checkNode(),
        ...checkInstall(root, pkg),
        checkPlaywrightTest(root),
        checkNodeTypes(root),
        await checkChromium(),
      ].filter((r): r is CheckResult => !!r),
    },
    { title: "Platform", results: await platformChecks(root) },
    { title: "Project files", results: [checkGitignore(root), checkHistory(root)] },
    {
      title: "Optional tools",
      results: [await checkOllama(), checkK6()],
    },
  ];
}
