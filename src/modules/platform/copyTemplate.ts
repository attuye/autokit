import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";

export interface CopyResult {
  created: string[]; // paths relative to the target, with forward slashes
  kept: string[]; // already there, left untouched
}

// Every file under dir, as paths relative to dir, sorted so output is the same on every machine.
// A plain walk rather than readdir's recursive option, whose Dirent.parentPath needs Node 20.12+.
async function listFiles(dir: string, prefix = ""): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(join(dir, prefix), { withFileTypes: true })) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(dir, path)));
    else if (entry.isFile()) files.push(path);
  }
  return files.sort();
}

// npm leaves .gitignore files out of published packages, so templates store dotfiles as "dot.gitignore"
const restoreDotfiles = (path: string) =>
  path
    .split(sep)
    .map((part) => (part.startsWith("dot.") ? part.slice(3) : part))
    .join(sep);

// Applies each replacement everywhere, in the order given (put longer keys first if one contains another)
export function applyReplacements(text: string, replacements: Record<string, string>): string {
  return Object.entries(replacements).reduce((out, [from, to]) => out.split(from).join(to), text);
}

// Copies a template folder into a repository. Replacements apply to file contents and to paths,
// e.g. "@scope/" → "@acme-qa/", and "dot.gitignore" becomes ".gitignore". A file that already exists is never overwritten: once copied, the
// files belong to the repository and its teams may have changed them.
export async function copyTemplate(
  from: string,
  to: string,
  replacements: Record<string, string> = {},
): Promise<CopyResult> {
  if (!existsSync(from)) throw new Error(`Template folder not found: ${from}`);
  const result: CopyResult = { created: [], kept: [] };

  for (const file of await listFiles(from)) {
    const target = restoreDotfiles(applyReplacements(file, replacements));
    const shown = target.split(sep).join("/");
    const destination = join(to, target);
    if (existsSync(destination)) {
      result.kept.push(shown);
      continue;
    }
    await mkdir(dirname(destination), { recursive: true });
    // LF everywhere: a template saved with Windows line endings (CRLF) must not produce CRLF files
    const content = (await readFile(join(from, file), "utf8")).replace(/\r\n/g, "\n");
    await writeFile(destination, applyReplacements(content, replacements));
    result.created.push(shown);
  }
  // Sorted by final name: "dot.gitignore" and ".gitignore" sort differently
  result.created.sort();
  result.kept.sort();
  return result;
}
