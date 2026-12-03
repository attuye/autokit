# AutoKit

**An automation assistant for Playwright test suites** · by AddisVerify

AutoKit generates page objects from live pages and analyzes your test history, so you can find flaky tests, broken tests and slow tests in seconds.

- **Rules first, AI optional.** Every core feature works offline and gives the same output every time. AI (a local LLM through Ollama) only refines the results, and its output is validated before use.
- **Built for real apps.** It handles pages behind login, scoped scans and SPAs, and gives clear hints when something doesn't match.
- **Fits your existing suite.** It's one CLI plus one Playwright reporter, and your tests don't change.

---

## Features

| Command | What it does |
|---|---|
| `autokit gen-po <url>` | Generates a Playwright page object from a live page |
| `autokit login <url>` | Saves a logged-in session for scanning protected pages |
| `autokit flaky` | Finds flaky and consistently failing tests, grouped by root cause |
| `autokit slow` | Ranks the slowest tests and shows their share of total test time |

---

## Installation

> AutoKit isn't published to npm yet. Install it locally:

```bash
git clone https://github.com/attuye/autokit.git
cd autokit
npm install
npx playwright install chromium
npm run build
npm link
```

Then, in your Playwright project:

```bash
npm link @addisverify/autokit
```

**Requirements:** Node.js 18+, and `@playwright/test` in your project. [Ollama](https://ollama.com) is optional; it's only needed for `--ai`.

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
├── core/               # shared: browser, DOM reader, locator strategy, AI provider, auth
├── modules/
│   ├── page_objects/   # gen-po: naming, templates, AI refinement
│   └── flaky/          # reporter, flaky analysis, failure grouping, slow tests
└── cli/                # command definitions
```

---

## Roadmap

- [x] Page object generator (rules + AI refinement)
- [x] Session support for protected pages
- [x] Flaky test tracker with failure grouping
- [x] Slow test report
- [ ] `gen-api`: Playwright API tests from OpenAPI specs
- [ ] `heal`: self-healing locators after UI changes
- [ ] Publish to npm

---

Built by [AddisVerify](https://github.com/attuye) · Addis Ababa, Ethiopia