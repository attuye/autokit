// import { test as base, expect, type Page } from "@playwright/test";
import { test as base, type Page } from "@playwright/test";
import { getDataSeed, seedData } from "@scope/qa-data";
import { expectAccessible, type A11yOptions } from "./accessibility";
import { expect } from "./matchers";

export interface BaseTestFixtures {
  /** Uncaught errors from the page's JavaScript during this test. */
  pageErrorLog: string[];
  /** Set to true with test.use() to let a test pass despite page errors. */
  allowPageErrors: boolean;
  /** await checkAccessibility(page) fails the test on WCAG 2.1 AA violations. */
  checkAccessibility: (page: Page, options?: A11yOptions) => Promise<void>;
  failOnPageErrors: void;
  recordDataSeed: void;
  recordOwnership: void;
}

export interface BaseWorkerFixtures {
  dataSeed: number;
}

function trackPageErrors(page: Page, log: string[]): void {
  page.on("pageerror", (error) => log.push(`${page.url()}: ${error.name}: ${error.message}`));
}

// Fixtures every product needs. A product adds its own (API client, sessions, page objects, login):
//   export const test = baseTest.extend<Product1Fixtures>({ ... });
export const baseTest = base.extend<BaseTestFixtures, BaseWorkerFixtures>({
  // DATA_SEED=<n> replays the random data of an earlier run; otherwise each worker gets a random seed
  dataSeed: [
    async ({}, use) => {
      const seed = Number(process.env.DATA_SEED);
      if (Number.isInteger(seed)) seedData(seed);
      await use(getDataSeed());
    },
    { scope: "worker", auto: true },
  ],

  // Shows the seed on every test in the report, so a failure can be replayed
  recordDataSeed: [
    async ({ dataSeed }, use, testInfo) => {
      testInfo.annotations.push({ type: "data-seed", description: String(dataSeed) });
      await use();
    },
    { auto: true },
  ],

  // Product, module and team as annotations, from the project's metadata (defineModuleProject), so other reporters
  // can group by them without meta() calls. The names follow reporting-labs' keys: product → component,
  // module → feature, team → team. AutoKit's own reporter reads the project metadata directly.
  recordOwnership: [
    async ({}, use, testInfo) => {
      const { product, module, team } = testInfo.project.metadata as Record<string, unknown>;
      const add = (type: string, value: unknown) => {
        if (typeof value === "string" && value && !testInfo.annotations.some((a) => a.type === type)) {
          testInfo.annotations.push({ type, description: value });
        }
      };
      add("component", product);
      add("feature", module);
      add("team", team);
      await use();
    },
    { auto: true },
  ],

  allowPageErrors: [false, { option: true }],

  pageErrorLog: async ({}, use) => {
    await use([]);
  },

  page: async ({ page, pageErrorLog }, use) => {
    trackPageErrors(page, pageErrorLog);
    await use(page);
  },

  // A JavaScript error in the app fails the test even when every assertion passed
  failOnPageErrors: [
    async ({ pageErrorLog, allowPageErrors }, use) => {
      await use();
      if (pageErrorLog.length && !allowPageErrors) {
        throw new Error(`Uncaught errors in the page:\n${pageErrorLog.join("\n")}`);
      }
    },
    { auto: true },
  ],

  checkAccessibility: async ({}, use, testInfo) => {
    await use((page, options) => expectAccessible(page, testInfo, options));
  },
});

export { expect, trackPageErrors };
