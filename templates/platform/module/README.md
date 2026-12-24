# __product__ / __module__

Tests for __product__'s __module__ module. The owning team is set in `autokit.platform.json` (and CODEOWNERS).

```
ui/     browser tests
api/    API tests
```

Run only this module:

```
npx playwright test --project=__product__-__module__
```

- Import from `@scope/__product__` only: its fixtures (`test`, `api`, `adminSession`), clients, data builders
  and page objects. Never import from another module; move shared code into `@scope/__product__` instead.
- The `*.example.spec.ts` files show the pattern. Replace them with real tests.
- Settings for this module only (timeout, retries, browser options) go in an optional `module.json`:
  `{ "timeout": 60000, "use": { "locale": "de-DE" } }`.