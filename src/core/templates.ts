import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// The templates folder: dist/templates when installed from npm (this file is dist/core/templates.js),
// the repository's templates/ when running from source (this file is src/core/templates.ts).
export function templatesDir(): string {
  const candidates = [join(here, "..", "templates"), join(here, "..", "..", "templates")];
  const dir = candidates.find((d) => existsSync(join(d, "platform")));
  if (!dir) throw new Error(`AutoKit's templates are missing (looked in ${candidates.join(", ")}). Reinstall AutoKit.`);
  return dir;
}
