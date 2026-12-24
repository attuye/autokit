import { createRequire } from "node:module";

// package.json is two folders up from both src/core (running from source) and dist/core (installed)
export const autokitVersion: string = (createRequire(import.meta.url)("../../package.json") as { version: string })
  .version;
