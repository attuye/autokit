import { defineConfig } from "@playwright/test";
import { platformDefaults, platformProjects } from "@scope/qa-playwright";

// One Playwright project per module, read from autokit.platform.json each time Playwright starts:
// "autokit add module" needs no change here. Run one module with npx playwright test --project=<product>-<module>
export default defineConfig({
  ...platformDefaults,
  projects: platformProjects(),
});
