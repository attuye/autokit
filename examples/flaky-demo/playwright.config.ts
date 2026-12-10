import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  retries: 1,
  reporter: [["list"], ["../../src/modules/flaky/reporter.ts"]],
});
