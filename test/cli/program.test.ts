import { describe, expect, it } from "vitest";
import { buildProgram } from "../../src/cli/program.js";

describe("CLI", () => {
  it("registers every command exactly once", () => {
    const names = buildProgram().commands.map((c) => c.name());
    expect(new Set(names).size).toBe(names.length); // no duplicates
    expect(names.sort()).toEqual([
      "analyze",
      "crawl",
      "doctor",
      "flaky",
      "gen-api",
      "gen-k6",
      "gen-po",
      "gen-ui",
      "heal",
      "init",
      "login",
      "perf",
      "ping-ai",
      "report",
      "slow",
    ]);
  });
});
