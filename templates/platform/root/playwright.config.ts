import { defineConfig } from "@playwright/test";
import { platformDefaults } from "@scope/qa-playwright";

// One Playwright project per module. "autokit add module" adds them here; run one module with
// npx playwright test --project=<product>-<module>
export default defineConfig({
  ...platformDefaults,
  projects: [],
});
