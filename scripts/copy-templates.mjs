// Copies templates/ to dist/templates/ so the platform templates ship inside the npm package
// (package.json "files" publishes only dist/). Runs as part of "npm run build".
import { cpSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "templates");
const to = join(root, "dist", "templates");

if (!existsSync(from)) throw new Error(`No templates folder at ${from}`);
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log(`✔ templates → ${to}`);
