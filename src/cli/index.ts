#!/usr/bin/env node
import { buildProgram } from "./program.js";

buildProgram()
  .parseAsync()
  .catch((err: Error) => {
    console.error(`✖ ${err.message.split("\n")[0]}`);
    process.exit(1);
  });
