import { execFileSync, spawn } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { findPlatformRoot, readPlatformConfig } from "./config.js";
import { affectedProjects, type PlatformProject, type ProjectFilter, selectProjects } from "./select.js";

const git = (root: string, args: string[]) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

// Files changed since the branch left base: commits, staged and unstaged edits, and new files not yet added.
// Paths are relative to the platform root (--relative), which may be a subfolder of the git repository.
export function changedFiles(root: string, base: string): string[] {
  let since: string;
  try {
    [since] = git(root, ["merge-base", base, "HEAD"]);
  } catch {
    throw new Error(
      `Cannot compare with "${base}": git does not know it here. Fetch it first (git fetch origin), and in CI check out the full history (actions/checkout with fetch-depth: 0).`,
    );
  }
  const changed = git(root, ["diff", "--name-only", "--relative", since]);
  const untracked = git(root, ["ls-files", "--others", "--exclude-standard"]);
  return [...new Set([...changed, ...untracked])].sort();
}

export interface RunOptions extends ProjectFilter {
  cwd: string;
  affected?: boolean;
  base?: string;
  list?: boolean; // print the projects, run nothing
  playwrightArgs?: string[]; // everything after --
}

// Returns Playwright's exit code (0 when there is nothing to run)
export async function runPlatform(opts: RunOptions): Promise<number> {
  const root = findPlatformRoot(opts.cwd);
  const config = await readPlatformConfig(root);
  let projects: PlatformProject[] = selectProjects(config, opts);

  if (!Object.values(config.products).some((p) => Object.keys(p.modules).length)) {
    console.log("Nothing to run: this platform has no modules yet. Add one: npx autokit add module <name>");
    return 0;
  }

  if (opts.affected) {
    const base = opts.base ?? "origin/main";
    const files = changedFiles(root, base);
    const affected = affectedProjects(config, files);
    const hit = new Set(affected.projects.map((p) => p.project));
    projects = projects.filter((p) => hit.has(p.project));
    if (affected.everything) console.log(`${affected.everything} changed: every module can be affected`);
    else console.log(`${files.length} file(s) changed since ${base}`);
  }

  if (!projects.length) {
    console.log(
      opts.affected ? "Nothing to run: no change affects a selected module" : "Nothing to run: no module matches",
    );
    return 0;
  }

  console.log(`Running ${projects.length} module(s): ${projects.map((p) => p.project).join(", ")}`);
  if (opts.list) return 0;

  // Playwright's own CLI, run with node: no shell, so arguments arrive as given on Windows too
  let cli: string;
  try {
    cli = createRequire(join(root, "package.json")).resolve("@playwright/test/cli");
  } catch {
    throw new Error(`@playwright/test is not installed in this platform. Run "npm install" in ${root} first.`);
  }
  const args = [cli, "test", ...projects.map((p) => `--project=${p.project}`), ...(opts.playwrightArgs ?? [])];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}
