import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { typecheckProject } from "../e2e/typecheck.js";

// Forward slashes: tsconfig paths and globs are safest that way on Windows too
const PACKAGES = resolve("templates", "platform", "packages").replaceAll("\\", "/");
const DIR = join("test", ".tmp", "templates-typecheck");

// Type-checks the template packages the way a platform repo will: as source, with @scope/* resolving
// to the sibling packages (npm workspaces do that in a real repo; "paths" does it here)
describe("platform templates", () => {
  it("type-check", () => {
    mkdirSync(DIR, { recursive: true });
    const tsconfig = join(DIR, "tsconfig.json");
    writeFileSync(
      tsconfig,
      JSON.stringify({
        compilerOptions: {
          target: "ES2022",
          module: "ESNext",
          moduleResolution: "Bundler",
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: ["node"],
          paths: { "@scope/*": [`${PACKAGES}/*/src/index.ts`] },
        },
        include: [`${PACKAGES}/**/*.ts`],
      }),
    );
    expect(typecheckProject(tsconfig)).toEqual([]);
  }, 60_000);
});
