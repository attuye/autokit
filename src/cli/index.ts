#!/usr/bin/env node
import { buildProgram } from "./program.js";

buildProgram()
  .parseAsync()
  .catch((err: Error) => {
    // Most errors show one line; a config error lists every problem in the file, one per line
    const message = err.name === "PlatformConfigError" ? err.message : err.message.split("\n")[0];
    console.error(`✖ ${message}`);
    process.exit(1);
  });
