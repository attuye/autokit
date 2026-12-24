# AutoKit

[![CI](https://github.com/attuye/autokit/actions/workflows/ci.yml/badge.svg)](https://github.com/attuye/autokit/actions/workflows/ci.yml)
**[▶ Live demo report](https://attuye.github.io/autokit/demo/)**: UI, API and performance results from a sample project, in one page.

**An automation assistant for Playwright test suites** · by Attuye

AutoKit generates page objects, API tests and k6 performance scripts, analyzes your test history, heals locators broken by UI changes, and puts UI, API and performance results in one HTML report.

- **Rules first, AI optional.** Every core feature works offline and gives the same output every time. AI (a local LLM through Ollama) only refines the results, and its output is validated before use.
- **Built for real apps.** It handles pages behind login, scoped scans and SPAs, and gives clear hints when something doesn't match.
- **Fits your existing suite.** It's one CLI plus one Playwright reporter, and your tests don't change.
- **Generated code vs. your code.** Generated infrastructure (page objects, clients, fixtures) is regenerated freely; starter tests are yours and are never overwritten without `--force`.

---

## Features

| Command                   | What it does                                                                                                      |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `autokit init`            | Sets up a project: config file, reporter, retries, `.gitignore`                                                   |
| `autokit init --platform` | Creates a QA monorepo for several products, modules and teams, with shared packages                               |
| `autokit add product`     | Adds a product to a QA monorepo: its shared package and `.env.example` block                                      |
| `autokit add module`      | Adds a module to a product, with example UI and API tests and an owning team                                      |
| `autokit sync`            | Regenerates a QA monorepo's `.github/CODEOWNERS`; `--check` fails CI when it is out of date                       |
| `autokit run`             | Runs a QA monorepo's tests by product, module or team, or only the modules a change can affect                    |
| `autokit doctor`          | Checks the setup and explains each problem it finds                                                               |
| `autokit login <url>`     | Saves a logged-in session for scanning protected pages                                                            |
| `autokit gen-po <url>`    | Generates a Playwright page object from a live page                                                               |
| `autokit crawl <url>`     | Finds your app's pages and adds them to `autokit.ui.json`                                                         |
| `autokit gen-ui`          | Generates page objects, fixtures and starter specs for many pages from a config file                              |
| `autokit gen-api <spec>`  | Generates typed API clients, tests and CRUD lifecycle tests from an OpenAPI spec, with response schema validation |
| `autokit gen-k6 <spec>`   | Generates k6 performance scripts (TypeScript) with load profiles and thresholds                                   |
| `autokit perf <script>`   | Runs a k6 script and saves its results, including the API's failing responses                                     |
| `autokit flaky`           | Finds flaky and consistently failing tests, grouped by root cause                                                 |
| `autokit slow`            | Ranks the slowest tests and shows their share of total test time                                                  |
| `autokit analyze`         | Explains the latest run: environment problems, regressions, shared root causes                                    |
| `autokit heal`            | Finds locators broken by UI changes and proposes fixes, with optional AI tie-breaking                             |
| `autokit report`          | One self-contained HTML report: Overview · UI · API · Performance                                                 |

---

## Installation

In your Playwright project:

```bash
npm i -D @attuye/autokit
npx playwright install chromium
```

Run commands with `npx autokit <command>`, or install it globally with `npm i -g @attuye/autokit` to use `autokit` in any folder.

**Requirements:** Node.js 20+, and `@playwright/test` in your project. Optional extras:

- [Ollama](https://ollama.com), for `--ai`
- [k6](https://grafana.com/docs/k6/) v1.0+, for running `gen-k6` scripts and `autokit perf`
- `ajv` and `ajv-formats` in your project, for `gen-api` schema validation

### From source

To try unreleased changes or work on AutoKit itself:

```bash
git clone https://github.com/attuye/autokit.git
cd autokit
npm install
npm run build
```

Then, in your Playwright project:

```bash
npm i -D path/to/autokit
```

This adds a `file:` dependency, which keeps working across future `npm install` runs. After changing AutoKit, run `npm run build` in the autokit folder and the project picks up the new version. To use the `autokit` command in any folder, run `npm link` once in the autokit folder.

---

## Quick start

```bash
autokit init                          # config, reporter, retries, .gitignore
autokit doctor                        # check the setup
autokit login https://staging.myapp.com/login
autokit crawl https://staging.myapp.com
autokit gen-ui
autokit gen-api https://petstore3.swagger.io/api/v3/openapi.json -o tests/api/petstore
autokit gen-k6 https://petstore3.swagger.io/api/v3/openapi.json -o perf
npx playwright test
autokit perf perf/scenarios/all.ts -e PROFILE=smoke -e SWAGGER_PETSTORE_BASE_URL=http://localhost:8080/api/v3
autokit report --open
```

Every command has `--help` with its full list of options.

---

## Set up a project: `init`

```bash
autokit init
```

- Creates `autokit.ui.json`. It can be filled from a list of pages, or later by `crawl`.
- If the app has a login, asks which pages need it: `all` (the default), `none`, or a list such as `/secure,/admin`. With `--yes`, use `--auth-pages`.
- Adds the AutoKit reporter to `playwright.config`.
- Makes sure retries are on, because flaky detection needs them.
- Adds `.autokit/` to `.gitignore`.

It's safe to run more than once: anything already set up is left as it is.

---

## A QA monorepo for several products: `init --platform`

For organizations that test several products, each split into modules owned by different teams, in one repository.

```bash
mkdir acme-qa
cd acme-qa
npx @attuye/autokit init --platform --scope @acme-qa --owners @acme/qa-leads
npm install
npx playwright install chromium
```

Run it in an empty folder or a freshly created GitHub repository. It creates:

```
autokit.platform.json   products, modules and the teams that own them
package.json            npm workspaces, Playwright, TypeScript and AutoKit
tsconfig.json
playwright.config.ts    one Playwright project per module
.env.example            copy to .env; each product adds its own block
.gitignore              .env, .autokit/ and Playwright output stay out of git
README.md
.github/
├── workflows/qa.yml    CI: checks and affected modules on pull requests, every module on main and nightly
└── CODEOWNERS          who reviews what, kept in step with autokit.platform.json (autokit sync)
packages/               shared by every product
├── qa-config/          loadEnv(schema): .env plus environment, checked with zod, clear errors
├── qa-api-client/      HttpClient (raw and expect), ApiError, ContractError, BaseSession, ServiceRegistry
├── qa-data/            uniqueId, uniqueEmail, seeded faker, boundaries() for boundary tests
└── qa-playwright/      baseTest fixtures, toHaveStatus and toFailWithStatus, accessibility checks
products/               one folder per product
```

| Option             | What it does                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `--scope <scope>`  | npm scope of the repository's packages, e.g. `@acme-qa` (asked if missing)   |
| `--owners <users>` | GitHub users or teams who own `packages/`, e.g. `@acme/qa-leads` or `attuye` |
| `--yes`            | No questions: use the flags                                                  |
| `--force`          | Also run in a folder with other files. Nothing is ever overwritten.          |

In PowerShell, a word that starts with `@` is read as a variable (`@acme` splats `$acme`), so quote it or leave the `@` out: `--owners "@acme/qa-leads"` or `--owners acme/qa-leads`. AutoKit adds a missing `@` to `--owners` and `--team-github`; `--scope` works the same way.

- **No build step.** The shared packages are used as TypeScript source: each `package.json` points `exports` at `src/index.ts`, and Playwright compiles it. Change a shared package and the next test run uses the change.
- **Safe to run in a new GitHub repository.** An existing `README.md`, `LICENSE` or `.gitignore` is kept; AutoKit adds only the `.gitignore` lines that are missing, such as `.autokit/`.
- **Refuses existing projects.** A folder with a `package.json` or an `autokit.platform.json` is left alone.
- **Pinned to the AutoKit that created it.** The new `package.json` depends on that AutoKit version, so templates and tool always match.

### Add a product: `add product`

```bash
npx autokit add product shop
npm install
```

A product is one app under test with one backend API. `add product shop` creates `products/shop/shared`, the package every module of the product imports as `@acme-qa/shop`:

```
products/shop/shared/src/
├── config.ts         loadShopConfig(): SHOP_API_BASE_URL (required), SHOP_WEB_BASE_URL, admin login
├── api/session.ts    ShopSession: write the product's login() here
├── api/clients/      one client per API area; HealthClient to start
├── api/client.ts     ShopApi: all clients together
├── fixtures.ts       test with api and adminSession fixtures, on top of baseTest
├── data/             data builders
└── pages/            page objects
```

It also adds a `# shop` block to `.env.example` and the product to `autokit.platform.json`. Run `npm install` afterwards so npm links the new package, and copy the new lines into your `.env`.

### Add a module: `add module`

```bash
npx autokit add module checkout --product shop --team payments --team-github @acme/qa-payments
npx playwright test --project=shop-checkout
```

A module is one area of a product that one team tests. `add module` creates `products/shop/modules/checkout` with `ui/` and `api/` example tests that import only from `@acme-qa/shop`, and registers the module in `autokit.platform.json`. `playwright.config.ts` reads that file on every run, so the new Playwright project `shop-checkout` exists at once and nothing else needs changing.

| Option                 | What it does                                                                      |
| ---------------------- | --------------------------------------------------------------------------------- |
| `--product <name>`     | The product. Not needed when the platform has only one (asked if missing)         |
| `--team <name>`        | The team that owns the module. A new team is created (asked if missing)           |
| `--team-github <team>` | GitHub team of a new team, used for CODEOWNERS. May be left empty and added later |
| `--yes`                | No questions: use the flags; the module has no team unless `--team` is given      |

- **Names** of products, modules and teams use lowercase letters, digits and hyphens. They become folder names, Playwright project names (`shop-checkout`) and variable prefixes (`SHOP_`).
- **Nothing is overwritten.** Both commands check everything first and stop with a clear message when the name is taken or the folder already exists.
- **Works from any folder** inside the platform.
  Every product's tests get two status matchers from `qa-playwright`, through the product's `expect`:

```ts
expect(await api.raw("post", "/orders", { body: {} })).toHaveStatus(400); // a raw response
await expect(customer.orders.get(otherCustomersOrder)).toFailWithStatus(404); // a call that should fail
```

On failure they print the request, the status and the response body. `toFailWithStatus` takes the call itself: Playwright's types leave custom matchers out after `.rejects`, so `expect(p).rejects.toHaveStatus(404)` would run but not type-check. The product's `api` also has `raw()` for negative tests, and `api.session(credentials)` returns the same session for the same user, so each worker logs a user in once.

### Who reviews what: `sync` and CODEOWNERS

`init --platform`, `add product` and `add module` keep `.github/CODEOWNERS` in step with `autokit.platform.json`, so GitHub asks the right team to review each pull request:

```
*                                 @acme/qa-leads
/packages/                        @acme/qa-leads
/products/shop/shared/            @acme/qa-catalog @acme/qa-payments
/products/shop/modules/checkout/  @acme/qa-payments
/products/shop/modules/search/    @acme/qa-catalog
```

- A module belongs to its team's GitHub team, and a product's shared package to every team with a module in it.
- The platform owners (`--owners` at init) own `packages/` and everything else, including modules whose team has no GitHub team yet. The file says which ones, in comments.
- After editing `autokit.platform.json` by hand, for example to move a module to another team, run `npx autokit sync`.
- In CI, `npx autokit doctor --platform` changes nothing and fails when CODEOWNERS is missing or out of date, listing the rules that differ.
- A CODEOWNERS that AutoKit did not write is left alone; `sync --force` replaces it.

For GitHub to request reviews, each team needs write access to the repository; to make reviews required, turn on "Require review from Code Owners" in the branch protection rules.

### Run by product, module or team: `run`

```bash
npx autokit run                                   # every module
npx autokit run --product shop                    # every module of shop
npx autokit run --team payments,catalog           # modules these teams own
npx autokit run --product shop --module checkout  # one module
npx autokit run --affected                        # only what your changes can affect
npx autokit run --team payments -- --headed       # after --: passed on to Playwright
```

`run` turns the filters into Playwright `--project` flags. Names can be comma-separated or the option repeated; different filters must all match. A name that is not in `autokit.platform.json` stops the run, so a typo never passes by running nothing. `--list` prints the modules that would run and runs nothing. The exit code is Playwright's.

`--affected` asks git which files changed since your branch left `--base` (default `origin/main`), including changes you have not committed yet, and runs only the modules they can affect:

| Changed files                                                                                                        | Modules that run       |
| -------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| `products/shop/modules/checkout/**`                                                                                  | `shop-checkout`        |
| `products/shop/shared/**`                                                                                            | every module of `shop` |
| `packages/**`, `autokit.platform.json`, `playwright.config.ts`, `package.json`, `package-lock.json`, `tsconfig.json` | every module           |
| anything else (README, docs, `.env.example`)                                                                         | none: the run passes   |

### CI: `.github/workflows/qa.yml`

`init --platform` writes a GitHub Actions workflow once; it is yours to change, and AutoKit never rewrites it.

- **Pull requests:** `tsc --noEmit`, `autokit doctor --platform`, then `autokit run --affected` against the pull request's base branch.
- **Pushes to main, every night, and by hand:** every module, then `autokit report`; the report and Playwright's report are uploaded as artifacts.

The tests read their settings from one repository secret, `QA_ENV`: in **Settings → Secrets and variables → Actions**, add it with the whole `.env` for CI as its value (the lines of `.env.example` with CI's values). One secret means a new product needs no workflow change. Pull requests from forks get no secrets, so their tests cannot run.

---

## Check the setup: `doctor`

```bash
autokit doctor
```

Checks the things that commonly go wrong, and explains how to fix each one:

- the AutoKit reporter is missing from `playwright.config`
- `.autokit/` isn't in `.gitignore`, so session cookies could be committed
- a saved session is missing
- an API base URL variable isn't set. When that happens, the generated API tests use the spec's default server, which may be a public one.
  In a QA platform, doctor checks from the platform's root wherever you run it, and adds a **Platform** section:

| Check                                                                                           | When it is wrong                          |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `autokit.platform.json` is valid                                                                | ✖ every problem in the file is listed     |
| `playwright.config.ts` uses `platformDefaults` and `platformProjects()`                         | ⚠ new modules or the reporter are missing |
| every product and module has its folder                                                         | ✖                                         |
| every folder under `products/` is registered                                                    | ⚠ its tests never run                     |
| every import follows the dependency rules (below)                                               | ✖ with the file, line and what to do      |
| `.github/CODEOWNERS` matches `autokit.platform.json`                                            | ✖ run `npx autokit sync`                  |
| each product's `<PRODUCT>_API_BASE_URL` is set, in `.env` (or `QA_ENV_FILE`) or the environment | ⚠ (UI tests are skipped without `_WEB_`)  |

The dependency rules keep products and teams independent: every import points down a level, never sideways or up.

| Code in                                     | May import                                               |
| ------------------------------------------- | -------------------------------------------------------- |
| a module (`products/shop/modules/checkout`) | `@acme-qa/shop`, the organization packages, npm packages |
| a product package (`products/shop/shared`)  | the organization packages, npm packages                  |
| an organization package (`packages/qa-*`)   | the other organization packages, npm packages            |

A relative import that leaves its own folder (`../../search/helpers`) and a deep import into a package (`@acme-qa/qa-config/src/http`) count as breaking the rules too. `npx autokit doctor --platform` runs only these checks; the CI workflow uses it, so a pull request that breaks a rule fails.

---

## Generate page objects: `gen-po`

```bash
autokit gen-po https://github.com/login --root main -n GitHubLoginPage -o pages/GitHubLoginPage.ts
```

**How it works:** it opens the page, collects visible interactive elements, and builds locator candidates in priority order (`data-testid` → role + name → label → placeholder → CSS). It then **checks each candidate against the live page** and keeps the first one that matches exactly one element.

**Output** (trimmed):

```ts
export class GitHubLoginPage {
  readonly page: Page;
  readonly usernameOrEmailInput: Locator;
  readonly passwordInput: Locator;
  readonly signInButton: Locator;
  readonly signInWithPasskeyButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.usernameOrEmailInput = page.getByRole("textbox", { name: "Username or email address", exact: true });
    this.passwordInput = page.getByLabel("Password", { exact: true });
    this.signInButton = page.getByRole("button", { name: "Sign in", exact: true });
    this.signInWithPasskeyButton = page.getByRole("button", { name: "Sign in with a passkey", exact: true });
  }

  async fillUsernameOrEmail(value: string) {
    await this.usernameOrEmailInput.fill(value);
  }
  async fillPassword(value: string) {
    await this.passwordInput.fill(value);
  }
  async clickSignIn() {
    await this.signInButton.click();
  }

  // Added by --ai
  async login(username: string, password: string) {
    await this.fillUsernameOrEmail(username);
    await this.fillPassword(password);
    await this.clickSignIn();
  }
}
```

Page objects contain **locators and actions only**. Assertions belong in your tests.

| Option                   | Description                                                              |
| ------------------------ | ------------------------------------------------------------------------ |
| `-n, --name <ClassName>` | Class name (defaults to one derived from the URL)                        |
| `-o, --out <file>`       | Write to a file instead of printing                                      |
| `-r, --root <selector>`  | Only scan inside a CSS selector (e.g. `main`, `form[action='/session']`) |
| `-a, --auth <file>`      | Use a saved session (see `login`)                                        |
| `--ai`                   | Improve names and add flow methods (e.g. `login()`) using a local LLM    |
| `--headed`               | Show the browser while scanning                                          |
| `-t, --timeout <ms>`     | Page load timeout (default 60000)                                        |

If a `--root` selector doesn't match, AutoKit suggests ones that do:

```
✖ Root not found: #login. Try: main, form[action='/session']
```

---

## Pages behind login: `login`

```bash
autokit login https://staging.myapp.com/login
autokit gen-po https://staging.myapp.com/dashboard --auth .autokit/auth.json
```

A browser opens and you log in by hand, so it works with OTP, SSO and captchas. The session is saved for later scans. If a scan gets redirected (e.g. the session expired), AutoKit warns you instead of silently generating a page object for the login screen.

> ⚠ The session file contains real cookies. Add `.autokit/` to `.gitignore` (`autokit init` does this for you).

---

## Find pages: `crawl`

```bash
autokit crawl https://staging.myapp.com
```

Follows the links on your app and adds the pages it finds to `autokit.ui.json`. Pages that are already in the config keep their settings. Links that would end the session, such as Logout, are skipped. See `autokit crawl --help` for the options.

---

## Many pages at once: `gen-ui`

Describe your pages once in `autokit.ui.json`, by hand or with `crawl`:

```json
{
  "baseUrl": "https://staging.myapp.com",
  "auth": ".autokit/auth.json",
  "pages": [
    { "name": "LoginPage", "path": "/login", "root": "form", "auth": false, "ai": true },
    { "name": "DashboardPage", "path": "/dashboard" }
  ]
}
```

```bash
autokit gen-ui -o tests/ui
```

```
tests/ui/
├── pages/            # page objects + fingerprints.json (regenerated)
├── fixtures.ts       # every page object as a Playwright fixture (regenerated)
└── specs/            # starter tests (yours: never overwritten without --force)
```

- **Fixtures**: tests receive ready-made page objects (`async ({ loginPage }) => ...`).
- **Starter specs**: a visibility smoke test per page, plus a test per detected flow. Credentials come from env vars (`LOGIN_USERNAME`), and the test is skipped if they're missing. Protected pages use the saved session automatically.
- **Stable names**: elements that match their previous fingerprint keep their previous property names, even when AI suggests better ones, so regenerating rarely breaks your specs. Use `--fresh-names` to accept new names.
- **Kept specs are checked**: specs are never overwritten, so `gen-ui` warns when a kept spec uses a name the new page object no longer has, or when its `storageState` line no longer matches the page's `auth` setting.
- **Auth**: when `auth` is set at the top, every page uses it unless it says `"auth": false`. Without a top-level `auth`, only pages with `"auth": true` use the session. Session paths are resolved relative to the config file.
- **Safe batches**: redirects (an expired session), HTTP errors and empty pages fail that page with ✖ instead of generating a page object for the wrong page. Its previous fingerprints are kept.
- **Partial runs**: `--only` and `--new` limit a run to some pages, so a big config doesn't rescan everything.

| Option                | Description                                |
| --------------------- | ------------------------------------------ |
| `-c, --config <file>` | Config file (default `autokit.ui.json`)    |
| `-o, --out <dir>`     | Output folder (default `tests/ui`)         |
| `--only <names>`      | Only these pages, e.g. `--only LoginPage`  |
| `--new`               | Only pages that haven't been generated yet |
| `--ai`                | Use AI for every page                      |
| `--force`             | Overwrite existing specs                   |
| `--fresh-names`       | Ignore previous names                      |
| `--headed`            | Show the browser while scanning            |

An example config lives in `examples/ui-the-internet/`.

---

## API tests from OpenAPI: `gen-api`

```bash
autokit gen-api https://petstore3.swagger.io/api/v3/openapi.json -o tests/api/petstore
```

```
tests/api/petstore/
├── clients/          # typed clients per tag, schemas, validator (regenerated)
└── tests/            # one spec per tag + lifecycle specs (yours: never overwritten without --force)
```

- **Typed clients**: one class per tag, one method per endpoint. Enums become unions (`status?: "available" | "pending" | "sold"`).
- **Tests**: a happy path per endpoint, plus 404 and missing-required-field tests **when the spec documents them**.
- **CRUD lifecycle tests**: when a resource supports create → read → update → delete, a serial test chains them with the **real ID** returned by create, and checks that the resource is gone at the end. `--list` shows the lifecycles AutoKit detected.
- **Sample data** from the spec's examples, defaults and enums. Created resources get unique IDs, so repeated runs don't collide.
- **Response schema validation** with Ajv, with readable errors (`"/0 must have required property 'name'"`).
- **Base URL per spec**, overridable with a dedicated env var (e.g. `SWAGGER_PETSTORE_BASE_URL`) that won't collide with your project's other variables. If it's unset, the tests warn and use the spec's server. Set `AUTOKIT_REQUIRE_BASE_URL=1` to make an unset variable an error instead, which is recommended in CI.
- **The response body is shown** in the failure message, so you see the server's error, not just the status: `HTTP 400 (expected 200): No Name provided. Try again?`

On the Swagger Petstore, the generated suite found 7 places where the API doesn't match its own spec, with no hand-written tests:

```
✘ addPet rejects body without required "name"      Expected: 400  Received: 200
✘ deleteOrder returns 404 for unknown resource      Expected: 404  Received: 200
✘ createUsersWithListInput returns 200              "(root) must be object"
✘ loginUser returns 200                             "response is not valid JSON: Logged in user session: ..."
```

| Option                  | Description                                     |
| ----------------------- | ----------------------------------------------- |
| `--list`                | Only list the operations and lifecycles found   |
| `-o, --out <dir>`       | Output folder                                   |
| `--base-url-env <name>` | Name of the env var that overrides the base URL |
| `--force`               | Overwrite existing test files                   |

Supports OpenAPI 3.x (JSON or YAML, file or URL). Convert Swagger 2.0 specs first with `npx swagger2openapi`.

---

## Performance scripts: `gen-k6`

```bash
autokit gen-k6 https://petstore3.swagger.io/api/v3/openapi.json -o perf
k6 run -e SWAGGER_PETSTORE_BASE_URL=http://localhost:8080/api/v3 -e PROFILE=load perf/scenarios/all.ts
```

```
perf/
├── lib/              # client, config, checks, summary (regenerated)
├── scenarios/        # one scenario per tag + all.ts (yours)
└── tsconfig.json     # editor support (npm i -D @types/k6)
```

Uses the same spec model and sample data as `gen-api`, and outputs **native TypeScript** (k6 v1.0+, no build step).

| Profile           | Shape                        |
| ----------------- | ---------------------------- |
| `smoke` (default) | 1 user, 30s                  |
| `load`            | ramp to 10 users, hold 3 min |
| `stress`          | climb to 100 users           |
| `spike`           | 5 → 100 users in 10s         |
| `soak`            | 10 users, 30 min             |

Or run a constant load with `-e VUS=20 -e DURATION=2m`.

- **Thresholds**: p95 < 500ms, errors < 1%, checks > 99%; k6 exits with code 99 when a threshold fails. A safety net aborts the run if more than 10% of requests fail. Override per run with `-e P95_MS=800 -e MAX_ERROR_RATE=0.02`, or set the defaults with `--p95` and `--error-rate`.
- **Response checks**: status, plus required fields, types and enums. When a check fails, the response is logged once per check per virtual user (`-e DEBUG_CHECKS=1` logs every failure):
  ```
  [autokit] loginUser body shape failed: GET /api/v3/user/login → HTTP 200 application/json: response is not valid JSON · body: Logged in user session: ...
  ```
  Query strings are hidden in these lines, because they can contain credentials.
- **Results saved for the report**: each run is written to `.autokit/perf/<scenario>-<profile>-<time>.json`, and the normal console summary is kept. Run k6 from your project root; `gen-k6` creates the folder. In CI, create it first (`mkdir -p .autokit/perf`).
- **Safe by default**: only read-only endpoints run. Endpoints that change data, or need existing IDs, are generated but commented out.
- **Metrics grouped per endpoint** with `name` tags, so dynamic IDs don't explode the metrics.

```
  █ THRESHOLDS
    checks             ✗ 'rate>0.99'  rate=88.88%
    http_req_duration  ✓ 'p(95)<500'  p(95)=19.45ms
    http_req_failed    ✓ 'rate<0.01'  rate=0.00%
```

Scenarios generated before results saving was added need two lines to save their results:

```ts
import { autokitSummary } from "../lib/summary.ts";
export const handleSummary = autokitSummary("pet"); // the scenario's name
```

> Only load-test systems you own or are allowed to stress.

---

## Run performance tests: `perf`

```bash
autokit perf perf/scenarios/all.ts -e PROFILE=smoke -e SWAGGER_PETSTORE_BASE_URL=http://localhost:8080/api/v3
```

Runs `k6 run` with your script and options, unchanged. The results are saved like a plain k6 run, with one addition: k6 itself only keeps totals, so `autokit perf` collects the **API's failing responses** and adds them to the run's results file. The report can then show the actual error, not just "10 of 10 failed":

```
✔ 1 failing check(s) captured in .autokit/perf/all-smoke-2026-12-08T00-13-21-000Z.json
```

It exits with k6's exit code, so a crossed threshold still fails CI. Plain `k6 run` keeps working, just without the captured responses.

---

## Flaky and failing tests: `flaky`

**1. Add the reporter** to `playwright.config.ts` (`autokit init` does this for you):

```ts
reporter: [["list"], ["@attuye/autokit/reporter"]],
retries: 1,
```

Each run appends its results to `.autokit/runs.jsonl`.

**2. After a few runs:**

```bash
autokit flaky
```

```
3 runs · 61 tests analyzed

Flaky (1)
~  33%  first mouse click events  (tests/ui/training/mousehover.spec.ts, chromium)  [timeout]
    runs 3 · passed 2 · flaky 1 · failed 0 · flips 0
    last error: Test timeout of 30000ms exceeded.

Failing (6 tests · 3 causes)
✖ 3 tests · timeout · tests/ui/training/autowait.spec.ts
    TimeoutError: locator.fill: Timeout 10000ms exceeded.
    - Playwright auto-wait check 3
    - Playwright auto-wait check 2
    - Playwright auto-wait check 1
✖ 2 tests · config/code error
    Error: browserType.launch: Unsupported chromium channel "firefox"
    - mouse click events another  (tests/ui/training/mousehover.spec.ts)
    - mouse click events with page  (tests/ui/training/mousehover.spec.ts)
✖ 1 test · missing file
    Error: ENOENT: no such file or directory, stat 'C:\path\to\ogg-voice.ogg'
    - drag and drop with age  (tests/ui/training/multiplefileupload.spec.ts)
```

- **Flaky:** it passed only on retry, or keeps flipping between pass and fail across runs.
- **Failing:** it failed in each of the last 3 runs, so it's broken, not flaky. Don't retry it; fix it.
- Failures are **grouped by cause** (timeout, assertion, unexpected HTTP status, missing file, config/code error, network), so 30 red tests read as the 3 problems they really are. HTTP failures are grouped per status, so 404s and 500s stay apart.

Options: `--all` (include stable tests), `--no-group`, `--min-runs <n>`, `--json` (for CI).

---

## Slow tests: `slow`

```bash
autokit slow
```

```
3 runs · 61 tests · ~14m 44s total test time (summed, not wall-clock)
 1.   2m 58s  login test  (tests/ui/training/browser.spec.ts, chromium)
              max 5m 06s: duration varies a lot between runs
 2.   2m 31s  select based drop-down test  (tests/ui/training/multi-select.spec.ts, chromium)
 3.   1m 41s  first mouse click events  (tests/ui/training/mousehover.spec.ts, chromium)
 4.    58.2s  Playwright auto-wait check 1  (tests/ui/training/autowait.spec.ts, chromium)  ⚠ never passed: time is from timeouts/retries

These 10 tests take 77% of total test time.
```

It uses the **median** of passing runs, so one bad run or a timeout doesn't distort the ranking.

Options: `-n, --top <n>`, `--over <seconds>`, `--json`.

---

## Explain a run: `analyze`

```bash
autokit analyze
```

Looks for patterns in the latest run, so you know where to start before debugging individual tests:

| Finding                         | Meaning                                                                                                                    |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Environment problem likely      | Most failures got the same kind of status: 404/405 (wrong URL or path), 401/403 (credentials), 5xx (the server is failing) |
| Server unreachable              | Tests couldn't connect: is the server running?                                                                             |
| Setup failed                    | Other failures may only be consequences                                                                                    |
| Many timeouts                   | The app may be slow or partly down                                                                                         |
| Elements not found across pages | The session expired, or the UI changed (`autokit heal`)                                                                    |
| One root cause                  | Most failures share the same error                                                                                         |
| New failures / fixed tests      | Compared with the previous run                                                                                             |

It also says how many failures no pattern explains: those are the ones to look at one by one. See `autokit analyze --help` for the options.

---

## Self-healing locators: `heal`

When a UI change breaks a locator, `heal` finds the element on the live page and proposes a fix. It never patches tests silently during a run.

```bash
npx playwright test
autokit heal --fingerprints tests/ui/pages/fingerprints.json
```

```
✔ LoginPage.loginButton   confidence 71%
    broken: getByRole('button', { name: 'Sign in' })
    fix:    getByRole("button", { name: "Login" })
    same: role, form, tag
    changed: name "Sign in" → "Login"; text "Sign in" → "Login"
```

**How it works:**

1. `gen-ui` saves a **fingerprint** of every element: role, name, label, placeholder, test ID, `id`, `name` attribute, tag, type, form and section heading.
2. The AutoKit **reporter** records which locators failed, telling "element not found" apart from "element found, but the assertion failed" (which is never healed).
3. `heal` opens the page, **scores every current element** against the fingerprint, and builds a fresh, unique locator for the best match.

| Confidence                   | Result                                                |
| ---------------------------- | ----------------------------------------------------- |
| ≥ 60%, with a clear winner   | ✔ proposed                                            |
| 40–60%, or a close runner-up | ? needs review                                        |
| < 40%                        | ✖ no confident match: possibly a real bug, not healed |

- `--apply` writes proposed fixes to the page objects and `fingerprints.json`. Reviews are never applied.
- `--ai` lets the local model break ties by meaning. It can only choose between real candidates, and it can't promote a weak match to an automatic fix:
  ```
  ✔ LoginPage.loginButton   confidence 58% (chosen by AI)
      broken: getByRole('button', { name: 'Submit' })
      fix:    getByRole("button", { name: "Login" })
      ai: Both buttons are part of the login form and serve the purpose of submitting the form.
  ```
- If the old locator works again, it reports "likely timing or app state", not a UI change.

Run the tests **before** `heal`: it works from the latest run in `.autokit/runs.jsonl`.

| Option                    | Description                           |
| ------------------------- | ------------------------------------- |
| `--fingerprints <path>`   | Fingerprints written by `gen-ui`      |
| `-a, --auth <file>`       | Session for protected pages           |
| `--min-confidence <n>`    | Threshold for proposals (default 0.6) |
| `--review-confidence <n>` | Threshold for reviews (default 0.4)   |
| `--apply`                 | Write proposed fixes                  |
| `--ai`                    | AI tie-break                          |

---

## The report: `report`

```bash
autokit report --open
```

One self-contained HTML file: no server, no internet, easy to share or attach to a CI run.

- **Overview**: a card per area (UI, API, Performance), plus **Needs attention**, which collects the real problems from all areas in one list: regressions, environment problems, consistently failing tests and failed performance thresholds.
- **UI** and **API**: each built from **its own latest run**, so a quick UI run doesn't hide your API results. Each shows the pass rate, run history, analysis, failures by cause, flaky, consistently failing and slow tests, and a searchable, sortable table of all tests.
- **Performance**: per scenario and profile: p95, median, average and max latency, requests, errors and checks, each threshold with its **actual value**, a p95 trend against the budget, and **failures by cause** with the API's actual response (captured by `autokit perf`).

A test counts as **API** when its Playwright project or file path contains `api`. Setup tests are left out, and everything else counts as **UI**.

The report has light and dark themes, prints cleanly, and keeps the selected tab in the URL (`report.html#perf`), so a link opens the same tab.
**In a QA platform** (`init --platform`), the reporter also records each test's product, module and team, and the report adds:

- **By module** on Overview: one row per module with its team, status, pass rate, failed and flaky counts, and the date of the run it comes from, with a Team filter. Each module shows its own latest run, so a run of only some modules (`run --affected`, `run --team`) does not hide the others.
- **Product, Module and Team filters** on the UI and API test tables. They work together with the status chips and the search box.

### With other reporters, such as reporting-labs

In a QA platform, `baseTest` adds every test's product, module and team as Playwright annotations: `component` (product), `feature` (module) and `team`. Reporters that read annotations group by them with no change to your tests. [reporting-labs](https://github.com/naveenautomationlabs/reporting-labs), for example, reads exactly these names, so its Feature tab and Team filter work at once. To use it next to AutoKit's report:

```bash
npm i -D reporting-labs
```

```ts
// playwright.config.ts
export default defineConfig({
  ...platformDefaults,
  projects: platformProjects(),
  reporter: [
    ...platformDefaults.reporter,
    ["reporting-labs", { open: "never", dimensions: ["priority", "feature", "owner", "team"] }],
  ],
});
```

Add `reporting-labs/` to `.gitignore`: it writes its report there on every run. AutoKit does not depend on it; any reporter that reads annotations works the same way.

| Option              | Description                                  |
| ------------------- | -------------------------------------------- |
| `-f, --file <path>` | Test history (default `.autokit/runs.jsonl`) |
| `--perf <dir>`      | k6 results (default `.autokit/perf`)         |
| `-o, --out <file>`  | Output file (default `.autokit/report.html`) |
| `--open`            | Open the report in your browser              |

---

## AI configuration

AutoKit uses a local model through Ollama by default, so nothing leaves your machine.

| Variable        | Default                  |
| --------------- | ------------------------ |
| `AUTOKIT_MODEL` | `qwen3:8b`               |
| `OLLAMA_URL`    | `http://localhost:11434` |

Check the connection with `autokit ping-ai`. The provider layer is swappable, so other providers can be added without touching the modules.

---

## Security

- **Never commit `.autokit/`.** It contains session cookies, test history and captured responses. `autokit init` adds it to `.gitignore`, and `autokit doctor` warns if it's missing.
- **Captured k6 responses are trimmed.** Query strings are hidden, and bodies are cut to 300 characters, but they can still contain data, so treat `.autokit/perf/` as private.
- **Only load-test systems you own or are allowed to stress.** Keep the `load`, `stress`, `spike` and `soak` profiles for your own environments, such as a local Docker container.

---

## Project structure

```
src/
├── core/               # browser, DOM reader, locator strategy, fingerprints, AI provider, auth, file output
├── modules/
│   ├── page_objects/   # gen-po: naming, templates, AI refinement, stable names
│   ├── ui/             # gen-ui: config, fixtures, specs, fingerprints
│   ├── crawl/          # crawl: link discovery, config merging
│   ├── api/            # gen-api: spec loader, clients, tests, schema validation, CRUD lifecycles
│   ├── perf/           # gen-k6 and perf: client, scenarios, checks, results capture
│   ├── flaky/          # reporter, flaky analysis, failure grouping, slow tests
│   ├── analyze/        # failure patterns for a run
│   ├── heal/           # broken-locator detection, matching, apply, AI tie-break
│   ├── doctor/         # setup checks
│   ├── init/           # project setup
│   ├── platform/       # init --platform: autokit.platform.json, template copier
│   └── report/         # HTML report: data and rendering
└── cli/                # command definitions
templates/platform/     # files init --platform copies into a QA monorepo (shipped as dist/templates/)
├── root/               # package.json, tsconfig.json, playwright.config.ts, .gitignore, README...
└── packages/           # qa-config, qa-api-client, qa-data, qa-playwright
```

---

## Development

```bash
npm install
npm test          # unit and end-to-end tests (Vitest)
npm run build
```

The end-to-end tests generate real output and type-check it: page objects, fixtures and specs, API clients and tests, the k6 scripts with their generated `tsconfig.json`, and a QA platform from `init --platform` that runs a module test. `npm run smoke` installs the packed package in an empty project, then creates a platform with it and runs a test there with a real `npm install`.

---

## Roadmap

- [x] Page object generator (rules + AI refinement)
- [x] Multi-page UI scaffold: page objects, fixtures, specs, stable names
- [x] Session support for protected pages
- [x] Flaky test tracker with failure grouping
- [x] Slow test report
- [x] API clients, tests and schema validation from OpenAPI
- [x] k6 performance scripts with profiles and thresholds
- [x] Self-healing locators with optional AI tie-break
- [x] Project setup and checks (`init`, `doctor`)
- [x] Crawl mode for `gen-ui`
- [x] CRUD chaining in `gen-api` (create → read → update → delete with real IDs)
- [x] Run analysis (`analyze`)
- [x] HTML report with UI, API and Performance tabs
- [x] k6 results and failing responses in the report (`perf`)
- [x] Load OpenAPI specs from local URLs reliably, and keep the port in relative server URLs
- [x] Publish to npm
- [x] QA platform setup for several products (`init --platform`)
- [x] Products and modules in a QA platform (`add product`, `add module`)
- [x] Team ownership in CODEOWNERS (`sync`)
- [x] Run by product, module, team or change (`run --affected`), with a CI workflow
- [x] Platform checks in `doctor`: dependency rules, folders, CODEOWNERS, `.env`
- [x] Report by product, module and team, with annotations other reporters can read

---

## License

[MIT](LICENSE)

Built by [Attu](https://github.com/attuye) · Addis Ababa, Ethiopia
