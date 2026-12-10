import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const BASE_OPTIONS = {
  target: "ES2022",
  module: "ESNext",
  moduleResolution: "Bundler",
  strict: true,
  noEmit: true,
  skipLibCheck: true,
  esModuleInterop: true,
  types: ["node"],
};

// Runs the local tsc on a project file; returns "error TS..." lines (empty = compiles)
function runTsc(project: string): string[] {
  try {
    execSync(`npx tsc -p "${project}" --pretty false`, { encoding: "utf8", stdio: "pipe" });
    return [];
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string };
    const out = `${e.stdout ?? ""}${e.stderr ?? ""}`;
    const errors = out.split(/\r?\n/).filter((line) => line.includes("error TS"));
    return errors.length ? errors : [out.trim() || e.message];
  }
}

// Type-checks every .ts file in a folder with Playwright-style settings
export function typecheck(
  dir: string,
  opts: { compilerOptions?: Record<string, unknown>; exclude?: string[] } = {},
): string[] {
  const config = {
    compilerOptions: { ...BASE_OPTIONS, ...opts.compilerOptions },
    include: ["**/*.ts"],
    exclude: opts.exclude ?? [],
  };
  const file = join(dir, "tsconfig.check.json");
  writeFileSync(file, JSON.stringify(config, null, 2));
  return runTsc(resolve(file));
}

// Type-checks using an existing tsconfig, e.g. the one gen-k6 writes
export function typecheckProject(tsconfigPath: string): string[] {
  return runTsc(resolve(tsconfigPath));
}
