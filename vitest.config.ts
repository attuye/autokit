import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Template packages import each other as @scope/...; in a platform repo npm workspaces link them
    alias: [{ find: /^@scope\/(.+)$/, replacement: resolve("templates/platform/packages/$1/src/index.ts") }],
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
