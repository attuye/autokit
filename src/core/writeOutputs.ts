import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export interface OutputFile {
  path: string;        // relative to the output folder
  content: string;
  overwrite?: boolean; // default true; user-owned files set false
}

export async function writeOutputs(
  files: OutputFile[],
  outDir: string,
  opts: { force?: boolean; quiet?: boolean } = {}
): Promise<void> {
  for (const f of files) {
    const target = join(outDir, f.path);
    if (f.overwrite === false && existsSync(target) && !opts.force) {
      if (!opts.quiet) console.error(`• kept ${target} (exists; use --force to overwrite)`);
      continue;
    }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, f.content, "utf8");
    if (!opts.quiet) console.error(`✔ ${target}`);
  }
}