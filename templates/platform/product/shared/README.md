# @scope/__product__

Everything __product__'s modules share: settings, API clients, test data and page objects. Tests in
`products/__product__/modules/` import only from `@scope/__product__`.

| File | What to do with it |
| --- | --- |
| `src/config.ts` | __product__'s settings from `__PRODUCT___*` variables. Add a variable here when the product needs one. |
| `src/api/session.ts` | **Write `login()`**: __product__'s login call, returning the access token. |
| `src/api/clients/` | One client per group of endpoints. `health.ts` is an example. |
| `src/api/client.ts` | Add each new client to `__Product__Api`, so tests can use `api.orders`... |
| `src/data/` | Test data builders, e.g. `buildCustomer()`. |
| `src/pages/` | Page objects: locators and actions, no assertions. `autokit gen-ui` can generate them. |
| `src/fixtures.ts` | Fixtures for every module's tests: `api`, `adminSession`, and your own. |

## Settings

Set these in `.env` at the repository root (copied from `.env.example`), or as CI secrets:

```
__PRODUCT___API_BASE_URL=     required: the API, e.g. http://localhost:3000/api
__PRODUCT___WEB_BASE_URL=     the web app, used as baseURL by every module's UI tests
__PRODUCT___ADMIN_EMAIL=      for the adminSession fixture
__PRODUCT___ADMIN_PASSWORD=
```

Shared code for every product lives in `packages/`; add to it only what every product can use.