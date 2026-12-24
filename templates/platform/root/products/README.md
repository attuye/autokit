# Products

One folder per product under test, created with `npx autokit add product <name>`:

```
products/<product>/
├─ shared/     the product's package: config, API clients, data builders, page objects, fixtures
└─ modules/    one folder of tests per module, e.g. auth, order, notification
```

Tests in a module import only from their own product's package. Products never import each other.