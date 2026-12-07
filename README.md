# AutoKit

[![CI](https://github.com/attuye/autokit/actions/workflows/ci.yml/badge.svg)](https://github.com/attuye/autokit/actions/workflows/ci.yml)

**An automation assistant for Playwright test suites** · by AddisVerify

AutoKit generates page objects, API tests and k6 performance scripts, analyzes your test history, and heals locators broken by UI changes.

- **Rules first, AI optional.** Every core feature works offline and gives the same output every time. AI (a local LLM through Ollama) only refines the results, and its output is validated before use.
- **Built for real apps.** It handles pages behind login, scoped scans and SPAs, and gives clear hints when something doesn't match.
- **Fits your existing suite.** It's one CLI plus one Playwright reporter, and your tests don't change.
- **Generated code vs. your code.** Generated infrastructure (page objects, clients, fixtures) is regenerated freely; starter tests are yours and are never overwritten without `--force`.

---

## Features

| Command | What it does |
|---|---|
| `autokit gen-po <url>` | Generates a Playwright page object from a live page |
| `autokit gen-ui` | Generates page objects, fixtures and starter specs for many pages from a config file |
| `autokit login <url>` | Saves a logged-in session for scanning protected pages |
| `autokit gen-api <spec>` | Generates typed API clients and tests from an OpenAPI spec, with response schema validation |
| `autokit gen-k6 <spec>` | Generates k6 performance scripts (TypeScript) with load profiles and thresholds |
| `autokit flaky` | Finds flaky and consistently failing tests, grouped by root cause |
| `autokit slow` | Ranks the slowest tests and shows their share of total test time |
| `autokit heal` | Finds locators broken by UI changes and proposes fixes, with optional AI tie-breaking |

---

## Installation

> AutoKit isn't published to npm yet. Install it locally:

```bash
git clone https://github.com/attuye/autokit.git
cd autokit
npm install
npx playwright install chromium
npm run build
```

Then, in your Playwright project:

```bash
npm i -D path/to/autokit
```

This adds a `file:` dependency, which keeps working across future `npm install` runs. After changing AutoKit, run `npm run build` in the autokit folder and the project picks up the new version.

**Requirements:** Node.js 20+, and `@playwright/test` in your project. Optional extras:
- [Ollama](https://ollama.com), for `--ai`
- [k6](https://grafana.com/docs/k6/) v1.0+, for running `gen-k6` scripts
- `ajv` and `ajv-formats` in your project, for `gen-api` schema validation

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

  async fillUsernameOrEmail(value: string) { await this.usernameOrEmailInput.fill(value); }
  async fillPassword(value: string) { await this.passwordInput.fill(value); }
  async clickSignIn() { await this.signInButton.click(); }

  // Added by --ai
  async login(username: string, password: string) {
    await this.fillUsernameOrEmail(username);
    await this.fillPassword(password);
    await this.clickSignIn();
  }
}
```

Page objects contain **locators and actions only**. Assertions belong in your tests.

| Option | Description |
|---|---|
| `-n, --name <ClassName>` | Class name (defaults to one derived from the URL) |
| `-o, --out <file>` | Write to a file instead of printing |
| `-r, --root <selector>` | Only scan inside a CSS selector (e.g. `main`, `form[action='/session']`) |
| `-a, --auth <file>` | Use a saved session (see `login`) |
| `--ai` | Improve names and add flow methods (e.g. `login()`) using a local LLM |
| `--headed` | Show the browser while scanning |
| `-t, --timeout <ms>` | Page load timeout (default 60000) |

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

> ⚠ The session file contains real cookies. Add `.autokit/` to `.gitignore`.

---

## Many pages at once: `gen-ui`

Describe your pages once in `autokit.ui.json`:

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
- **Stable names**: elements that match their previous fingerprint keep their previous property names, so regenerating never breaks your specs. Use `--fresh-names` to opt out.
- **Safe batches**: redirects (an expired session), HTTP errors and empty pages fail that page with ✖ instead of generating a page object for the wrong page. Its previous fingerprints are kept.
- **Auth by default**: when `auth` is set at the top, every page uses it unless it says `"auth": false`. Session paths are resolved relative to the config file.

| Option | Description |
|---|---|
| `-c, --config <file>` | Config file (default `autokit.ui.json`) |
| `-o, --out <dir>` | Output folder (default `tests/ui`) |
| `--ai` | Use AI for every page |
| `--force` | Overwrite existing specs |
| `--fresh-names` | Ignore previous names |
| `--headed` | Show the browser while scanning |

An example config lives in `examples/ui-the-internet/`.

---

## API tests from OpenAPI: `gen-api`

```bash
autokit gen-api https://petstore3.swagger.io/api/v3/openapi.json -o tests/api/petstore
```

```
tests/api/petstore/
├── clients/          # typed clients per tag, schemas, validator (regenerated)
└── tests/            # one spec per tag (yours: never overwritten without --force)
```

- **Typed clients**: one class per tag, one method per endpoint. Enums become unions (`status?: "available" | "pending" | "sold"`).
- **Tests**: a happy path per endpoint, plus 404 and missing-required-field tests **when the spec documents them**.
- **Sample data** from the spec's examples, defaults and enums.
- **Response schema validation** with Ajv, with readable errors (`"/0 must have required property 'name'"`).
- **Base URL per spec**, overridable with a dedicated env var (e.g. `SWAGGER_PETSTORE_BASE_URL`) that won't collide with your project's other variables.
- **The response body is shown** in the failure message, so you see the server's error, not just the status.

On the Swagger Petstore, the generated suite found 7 places where the API doesn't match its own spec, with no hand-written tests:

```
✘ addPet rejects body without required "name"      Expected: 400  Received: 200
✘ deleteOrder returns 404 for unknown resource      Expected: 404  Received: 200
✘ createUsersWithListInput returns 200              "(root) must be object"
✘ loginUser returns 200                             "response is not valid JSON: Logged in user session: ..."
```

| Option | Description |
|---|---|
| `--list` | Only list the operations found |
| `-o, --out <dir>` | Output folder |
| `--base-url-env <name>` | Name of the env var that overrides the base URL |
| `--force` | Overwrite existing test files |

Supports OpenAPI 3.x (JSON or YAML, file or URL). Convert Swagger 2.0 specs first with `npx swagger2openapi`.

---

## Performance scripts: `gen-k6`

```bash
autokit gen-k6 https://petstore3.swagger.io/api/v3/openapi.json -o perf
k6 run -e SWAGGER_PETSTORE_BASE_URL=http://localhost:8080/api/v3 -e PROFILE=load perf/scenarios/all.ts
```

```
perf/
├── lib/              # client, config (profiles, thresholds), checks (regenerated)
├── scenarios/        # one scenario per tag + all.ts (yours)
└── tsconfig.json     # editor support (npm i -D @types/k6)
```

Uses the same spec model and sample data as `gen-api`, and outputs **native TypeScript** (k6 v1.0+, no build step).

| Profile | Shape |
|---|---|
| `smoke` (default) | 1 user, 30s |
| `load` | ramp to 10 users, hold 3 min |
| `stress` | climb to 100 users |
| `spike` | 5 → 100 users in 10s |
| `soak` | 10 users, 30 min |

Or run a constant load with `-e VUS=20 -e DURATION=2m`.

- **Thresholds**: p95 < 500ms, errors < 1%, checks > 99%; k6 exits with code 99 when a threshold fails. A safety net aborts the run if more than 10% of requests fail. Override per run with `-e P95_MS=800 -e MAX_ERROR_RATE=0.02`, or set the defaults with `--p95` and `--error-rate`.
- **Response checks**: status, plus required fields, types and enums (`-e DEBUG_CHECKS=1` logs why a check failed).
- **Safe by default**: only read-only endpoints run. Endpoints that change data, or need existing IDs, are generated but commented out.
- **Metrics grouped per endpoint** with `name` tags, so dynamic IDs don't explode the metrics.

```
  █ THRESHOLDS
    checks             ✗ 'rate>0.99'  rate=88.88%
    http_req_duration  ✓ 'p(95)<500'  p(95)=19.45ms
    http_req_failed    ✓ 'rate<0.01'  rate=0.00%
```

> Only load-test systems you own or are allowed to stress.

---

## Flaky and failing tests: `flaky`

**1. Add the reporter** to `playwright.config.ts`:

```ts
reporter: [["list"], ["@addisverify/autokit/reporter"]],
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
- Failures are **grouped by cause** (timeout, assertion, missing file, config/code error, network), so 30 red tests read as the 3 problems they really are.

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

| Confidence | Result |
|---|---|
| ≥ 60%, with a clear winner | ✔ proposed |
| 40–60%, or a close runner-up | ? needs review |
| < 40% | ✖ no confident match: possibly a real bug, not healed |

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

| Option | Description |
|---|---|
| `--fingerprints <path>` | Fingerprints written by `gen-ui` |
| `-a, --auth <file>` | Session for protected pages |
| `--min-confidence <n>` | Threshold for proposals (default 0.6) |
| `--review-confidence <n>` | Threshold for reviews (default 0.4) |
| `--apply` | Write proposed fixes |
| `--ai` | AI tie-break |

---

## AI configuration

AutoKit uses a local model through Ollama by default, so nothing leaves your machine.

| Variable | Default |
|---|---|
| `AUTOKIT_MODEL` | `qwen3:8b` |
| `OLLAMA_URL` | `http://localhost:11434` |

The provider layer is swappable, so other providers can be added without touching the modules.

---

## Project structure

```
src/
├── core/               # browser, DOM reader, locator strategy, fingerprints, AI provider, auth, file output
├── modules/
│   ├── page_objects/   # gen-po: naming, templates, AI refinement, stable names
│   ├── ui/             # gen-ui: config, fixtures, specs, fingerprints
│   ├── api/            # gen-api: spec loader, clients, tests, schema validation
│   ├── perf/           # gen-k6: client, scenarios, profiles, response checks
│   ├── flaky/          # reporter, flaky analysis, failure grouping, slow tests
│   └── heal/           # broken-locator detection, matching, apply, AI tie-break
└── cli/                # command definitions
```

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
- [ ] Crawl mode for `gen-ui`
- [ ] CRUD chaining in `gen-api` (create → read → update → delete with real IDs)
- [ ] Publish to npm

---

Built by [AddisVerify](https://github.com/attuye) · Addis Ababa, Ethiopia