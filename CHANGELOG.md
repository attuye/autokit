# Changelog

All notable changes to AutoKit are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).
While AutoKit is in 0.x, a minor version (0.1 → 0.2) may include breaking changes; they are always listed under **Changed**.

## [Unreleased]

## [0.1.0] - 2026-12-11

First public release.

### Added

- **Setup:** `init` prepares a project (config, reporter, retries, `.gitignore`); `doctor` checks the setup and explains each problem; `login` saves a session for protected pages; `ping-ai` checks the optional local AI.
- **UI:** `gen-po` generates a page object from a live page, checking every locator is unique; `gen-ui` generates page objects, fixtures and starter specs for many pages, keeping element names stable across runs; `crawl` finds an app's pages and adds them to the config.
- **API:** `gen-api` generates typed clients, tests, response-schema validation and CRUD lifecycle tests from an OpenAPI 3.x spec (file or URL, JSON or YAML).
- **Performance:** `gen-k6` generates k6 TypeScript scripts with load profiles, thresholds and response checks; `perf` runs them and saves the API's failing responses with the results.
- **Results:** a Playwright reporter that records every run; `flaky` and `slow` analyze the history; `analyze` explains a run (environment problems, regressions, shared causes); `heal` proposes fixes for locators broken by UI changes, with optional AI tie-breaking.
- **Report:** `report` creates a self-contained HTML report with Overview, UI, API and Performance tabs.

[Unreleased]: https://github.com/attuye/autokit/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/attuye/autokit/releases/tag/v0.1.0
