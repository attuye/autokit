# Changelog

All notable changes to AutoKit are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).
While AutoKit is in 0.x, a minor version (0.1 → 0.2) may include breaking changes; they are always listed under **Changed**.

## [Unreleased]

## [0.2.0] - 2026-12-24

The platform release: AutoKit can now scaffold and run a QA monorepo for several products, modules and teams. Checked by moving etm-qa-platform's auth and orders tests onto it (85 tests).

### Added

- `autokit run` explains a missing install ("Run npm install first") instead of Node's "Cannot find module" error.
- `autokit init --platform` creates a QA monorepo for several products, modules and teams: npm workspaces, `autokit.platform.json`, root `package.json`, `tsconfig.json`, `playwright.config.ts`, `.gitignore`, `.env.example` and README, plus four shared packages.
- Shared packages for platforms, used as TypeScript source with no build step: `qa-config` (`loadEnv` with zod, base variables, services map), `qa-api-client` (`HttpClient`, `ApiError`, `ContractError`, `urlPath`, `BaseSession`, `ServiceRegistry`), `qa-data` (`uniqueId`, `uniqueEmail`, seeded faker, `boundaries`, `lengthBoundaries`) and `qa-playwright` (`baseTest` with data seed, page-error and accessibility fixtures, `defineModuleProject`, `platformDefaults`).
- `autokit add product <name>` adds a product to a platform: `products/<name>/shared`, a package with the product's config, API session and clients, fixtures, data builders and page objects, plus its `.env.example` block.
- `autokit add module <name>` adds a module to a product, with example UI and API tests and a README, and an owning team (`--team`, created with `--team-github` when new).
- `autokit sync` writes `.github/CODEOWNERS` from `autokit.platform.json`: platform owners for everything, a product's teams for its shared package, each module's team for its folder. `init --platform`, `add product` and `add module` run it themselves; `sync --check` fails CI when the file is out of date, and a CODEOWNERS that AutoKit did not write is kept unless `--force` is given.
- `autokit run` runs a platform's tests by `--product`, `--module` or `--team`, or only the modules a change can affect (`--affected --base origin/main`, uncommitted changes included); arguments after `--` go to Playwright, and the exit code is Playwright's.
- `init --platform` writes `.github/workflows/qa.yml`: typecheck, `sync --check` and `run --affected` on pull requests; every module and the AutoKit report on main, nightly and by hand. Settings come from one `QA_ENV` secret.
- `autokit doctor` in a QA platform adds a Platform section: a valid `autokit.platform.json`, the root Playwright config, every product and module folder present and registered, imports that follow the dependency rules (modules use only their product and the organization packages; products only the organization packages), CODEOWNERS up to date, and each product's `.env` variables. `doctor --platform` runs only these checks, and the CI workflow uses it.
- In a QA platform the AutoKit reporter records each test's product, module and team, and the report adds a By module table on Overview (each module from its own latest run, with a Team filter) and Product, Module and Team filters on the UI and API test tables.
- The platform's `baseTest` adds product, module and team to every test as annotations (`component`, `feature`, `team`), so reporters such as reporting-labs can group by them without changes to the tests.
- `qa-playwright` adds the status matchers `toHaveStatus` (raw responses and API errors) and `toFailWithStatus` (a call that should fail); the product template adds `api.raw()` for negative tests and reuses one session per user. Found by moving etm-qa-platform's tests onto the scaffold.
- `--owners` and `--team-github` accept GitHub handles without the `@`, which PowerShell would otherwise read as a variable.
- The platform's `playwright.config.ts` reads `autokit.platform.json` on every run (`platformProjects()`), so a new module needs no config change.
- The package smoke test creates a platform from the packed package with `init --platform`, `add product` and `add module`, installs it and runs a test in it.

## [0.1.1] - 2026-12-17

### Added

- `init` asks which pages need login (`all` by default, `none`, or a list of paths); `--auth-pages` does the same with `--yes`. Pages in a list get `"auth": true` instead of every other page needing `"auth": false`.
- `doctor` checks that `@types/node` is installed in TypeScript projects (without it, editors show "Cannot find name 'process'").
- `gen-ui` warns when a kept spec no longer matches the regenerated page object: names it uses that no longer exist, or a `storageState` line that disagrees with the page's `auth` setting.
- New failure category, "spec uses a name its page object no longer has", for errors like `toBeVisible can be only used with Locator object, was called with undefined`.

### Fixed

- `doctor` treated `retries: process.env.CI ? 2 : 0` as fine; it now warns that local runs have no retries, and suggests `process.env.CI ? 2 : 1`.
- `doctor` printed the "Project files" section twice, and its install hints pointed at a local folder instead of `@attuye/autokit`.
- The generated API client printed "…_BASE_URL is not set" once per Playwright worker, and again after every failed test; it now prints once per run.
- The AI summary in `gen-ui` and `gen-po` counted renames that stable names had undone. It now counts only renames that are in the page object, and says how many suggestions kept their previous names.
- "1 elements" is now "1 element" in `gen-ui`, `gen-po` and `crawl`.

## [0.1.0] - 2026-12-11

First public release.

### Added

- **Setup:** `init` prepares a project (config, reporter, retries, `.gitignore`); `doctor` checks the setup and explains each problem; `login` saves a session for protected pages; `ping-ai` checks the optional local AI.
- **UI:** `gen-po` generates a page object from a live page, checking every locator is unique; `gen-ui` generates page objects, fixtures and starter specs for many pages, keeping element names stable across runs; `crawl` finds an app's pages and adds them to the config.
- **API:** `gen-api` generates typed clients, tests, response-schema validation and CRUD lifecycle tests from an OpenAPI 3.x spec (file or URL, JSON or YAML).
- **Performance:** `gen-k6` generates k6 TypeScript scripts with load profiles, thresholds and response checks; `perf` runs them and saves the API's failing responses with the results.
- **Results:** a Playwright reporter that records every run; `flaky` and `slow` analyze the history; `analyze` explains a run (environment problems, regressions, shared causes); `heal` proposes fixes for locators broken by UI changes, with optional AI tie-breaking.
- **Report:** `report` creates a self-contained HTML report with Overview, UI, API and Performance tabs.

[Unreleased]: https://github.com/attuye/autokit/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/attuye/autokit/compare/v0.1.1...v0.2.0
[0.1.1]: https://github.com/attuye/autokit/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/attuye/autokit/releases/tag/v0.1.0
