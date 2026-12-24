import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlaywrightTestConfig, Project } from "@playwright/test";
import { loadDotenv } from "@scope/qa-config";

export interface ModuleProjectOptions {
  product: string;
  module: string;
  /** The team that owns the module, from autokit.platform.json. */
  team?: string;
  baseURL?: string;
  /** Repository root; defaults to the folder Playwright runs from. */
  root?: string;
}

// What a module may change for itself in products/<product>/modules/<module>/module.json
const MODULE_SETTINGS = ["timeout", "retries", "use"] as const;
type ModuleSettings = Pick<Project, (typeof MODULE_SETTINGS)[number]>;

function readModuleSettings(file: string): ModuleSettings {
  if (!existsSync(file)) return {};
  let settings: Record<string, unknown>;
  try {
    settings = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${(err as Error).message}`);
  }
  const unknown = Object.keys(settings).filter((k) => !(MODULE_SETTINGS as readonly string[]).includes(k));
  if (unknown.length) {
    throw new Error(`${file}: unknown setting(s) ${unknown.join(", ")}. Allowed: ${MODULE_SETTINGS.join(", ")}`);
  }
  return settings as ModuleSettings;
}

// One Playwright project per module: named product1-order, running products/product1/modules/order,
// with product, module and team in its metadata so reports can be filtered by them.
export function defineModuleProject(options: ModuleProjectOptions): Project {
  const dir = join(options.root ?? process.cwd(), "products", options.product, "modules", options.module);
  const settings = readModuleSettings(join(dir, "module.json"));
  return {
    name: `${options.product}-${options.module}`,
    testDir: dir,
    ...(settings.timeout !== undefined ? { timeout: settings.timeout } : {}),
    ...(settings.retries !== undefined ? { retries: settings.retries } : {}),
    use: { ...(options.baseURL ? { baseURL: options.baseURL } : {}), ...settings.use },
    metadata: { product: options.product, module: options.module, team: options.team ?? null },
  };
}

interface PlatformFile {
  products?: Record<string, { modules?: Record<string, { team?: string }> }>;
}

// "order-history" → "ORDER_HISTORY", the same rule AutoKit uses when it writes .env.example
const envPrefix = (name: string) => name.toUpperCase().replace(/-/g, "_");

// One project per module in autokit.platform.json, read each time Playwright starts, so a module added
// with "autokit add module" runs without editing playwright.config.ts. A product's web address comes
// from <PRODUCT>_WEB_BASE_URL, e.g. PRODUCT1_WEB_BASE_URL, in .env or the environment.
export function platformProjects(options: { root?: string } = {}): Project[] {
  const root = options.root ?? process.cwd();
  const file = join(root, "autokit.platform.json");
  if (!existsSync(file))
    throw new Error(`No autokit.platform.json in ${root}. Run Playwright from the repository root.`);
  let platform: PlatformFile;
  try {
    platform = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`${file} is not valid JSON: ${(err as Error).message}`);
  }
  loadDotenv(process.env.QA_ENV_FILE ?? join(root, ".env")); // <PRODUCT>_WEB_BASE_URL may be in .env

  const sorted = <T>(record: Record<string, T> = {}) => Object.entries(record).sort(([a], [b]) => a.localeCompare(b));
  return sorted(platform.products).flatMap(([product, { modules }]) =>
    sorted(modules).map(([module, { team }]) =>
      defineModuleProject({ product, module, team, root, baseURL: process.env[`${envPrefix(product)}_WEB_BASE_URL`] }),
    ),
  );
}

// Settings every platform repo starts with; the generated playwright.config.ts spreads them in
export const platformDefaults: PlaywrightTestConfig = {
  retries: process.env.CI ? 2 : 1,
  reporter: [["list"], ["html", { open: "never" }], ["@attuye/autokit/reporter"]],
  use: { trace: "retain-on-failure" },
};
