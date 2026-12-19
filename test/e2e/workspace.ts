import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";

// What npm workspaces do on "npm install": link each package folder into node_modules/<scope>/<name>.
// Junctions also work on Windows without admin rights; Linux ignores the type.
export function linkWorkspaces(dir: string, scope: string, packages: Record<string, string>): void {
  mkdirSync(join(dir, "node_modules", scope), { recursive: true });
  for (const [name, folder] of Object.entries(packages)) {
    symlinkSync(join(dir, folder), join(dir, "node_modules", scope, name), "junction");
  }
}

export const ORG_PACKAGES = {
  "qa-config": "packages/qa-config",
  "qa-api-client": "packages/qa-api-client",
  "qa-data": "packages/qa-data",
  "qa-playwright": "packages/qa-playwright",
};
