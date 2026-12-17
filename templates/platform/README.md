# Platform templates

Files that `autokit init --platform`, `add product` and `add module` copy into a QA monorepo.
They are not part of AutoKit's own code: AutoKit's `tsc` build skips this folder, and `npm run build`
copies it unchanged to `dist/templates/`, so it ships inside the npm package.

- `packages/`: the organization packages (`qa-config`, `qa-api-client`, `qa-data`, `qa-playwright`).
  They are used as TypeScript source with no build step: each `package.json` has
  `"exports": { ".": "./src/index.ts" }`.
- `@scope/` in any file is replaced with the repository's own scope (for example `@acme-qa/`) when copied.

Each template package is tested from `test/templates/`.
