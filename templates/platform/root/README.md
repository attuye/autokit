# @scope QA platform

End-to-end and API tests for every product, in one repository. Set up with
[AutoKit](https://www.npmjs.com/package/@attuye/autokit); see `autokit.platform.json` for the products,
modules and teams.

## Getting started

```
npm install
npx playwright install chromium
cp .env.example .env
npm run typecheck
```

Fill in `.env` before running tests. On Windows cmd, use `copy .env.example .env`.

## Layout

```
packages/     shared by every product: qa-config, qa-api-client, qa-data, qa-playwright
products/     one folder per product: a shared package plus one test folder per module
```

The shared packages are used as TypeScript source, with no build step: change them and the next test run
uses the change.

## Rules

- Module tests import from their own product's package and from `packages/`, never from another module.
- A product's package imports only from `packages/`, never from another product.
- `packages/` never imports a product.

`npx autokit doctor` checks these rules.

## Running tests

```
npm test                                      every module
npx playwright test --project=<product>-<module>   one module
npm run report                                AutoKit report
```