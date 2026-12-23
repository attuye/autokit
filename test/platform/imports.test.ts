import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createModule } from "../../src/modules/platform/addModule.js";
import { createProduct } from "../../src/modules/platform/addProduct.js";
import { addModule, addProduct, newPlatformConfig, readPlatformConfig } from "../../src/modules/platform/config.js";
import { findImports, findImportViolations } from "../../src/modules/platform/imports.js";
import { createPlatform } from "../../src/modules/platform/init.js";

const DIR = join("test", ".tmp", "imports");
let config = addProduct(addProduct(newPlatformConfig("@acme-qa", ["@acme/qa-leads"]), "shop"), "admin");
config = addModule(addModule(config, "shop", "checkout"), "shop", "search");

const write = (path: string, text: string) => {
    mkdirSync(dirname(join(DIR, path)), { recursive: true });
    writeFileSync(join(DIR, path), text);
};
const problems = () => findImportViolations(DIR, config).map((v) => `${v.file}:${v.line} ${v.specifier}`);

beforeEach(() => {
    for (const pkg of ["qa-config", "qa-data", "qa-playwright"]) write(`packages/${pkg}/src/index.ts`, "export {};\n");
    write(
        "products/shop/shared/src/index.ts",
        'export * from "./fixtures";\nimport { loadEnv } from "@acme-qa/qa-config";\n',
    );
    write("products/admin/shared/src/index.ts", "export {};\n");
});
afterEach(() => rmSync(DIR, { recursive: true, force: true }));

describe("findImports", () => {
    it("finds static, side-effect, re-export, dynamic and require imports, with their lines", () => {
        const text = [
            'import { a } from "a";',
            "import {",
            "  b,",
            '} from "b";',
            'import type { C } from "c";',
            'import "d";',
            'export { e } from "e";',
            'const f = await import("f");',
            'const g = require("g");',
        ].join("\n");
        expect(findImports(text)).toEqual([
            { specifier: "a", line: 1 },
            { specifier: "b", line: 4 },
            { specifier: "c", line: 5 },
            { specifier: "d", line: 6 },
            { specifier: "e", line: 7 },
            { specifier: "f", line: 8 },
            { specifier: "g", line: 9 },
        ]);
    });

    it("ignores imports inside comments", () => {
        expect(findImports('// import { x } from "x";\n/* import "y"; */\nimport "z";')).toEqual([
            { specifier: "z", line: 3 },
        ]);
    });
});

describe("findImportViolations", () => {
    it("accepts a platform that follows the rules", () => {
        write(
            "products/shop/modules/checkout/api/pay.spec.ts",
            'import { expect, test } from "@acme-qa/shop";\nimport { uniqueEmail } from "@acme-qa/qa-data";\nimport { faker } from "@faker-js/faker";\nimport { cart } from "./helpers";\n',
        );
        write("packages/qa-playwright/src/project.ts", 'import { loadDotenv } from "@acme-qa/qa-config";\n');
        expect(problems()).toEqual([]);
    });

    it("finds a module that uses another product, or reaches into another module", () => {
        write(
            "products/shop/modules/checkout/api/pay.spec.ts",
            'import { test } from "@acme-qa/shop";\nimport { AdminApi } from "@acme-qa/admin";\nimport { query } from "../../search/helpers";\n',
        );
        expect(problems()).toEqual([
            "products/shop/modules/checkout/api/pay.spec.ts:2 @acme-qa/admin",
            "products/shop/modules/checkout/api/pay.spec.ts:3 ../../search/helpers",
        ]);
        const [other, sideways] = findImportViolations(DIR, config);
        expect(other.problem).toBe(
            "a module may only use @acme-qa/shop and the organization packages; move shared code to @acme-qa/shop",
        );
        expect(sideways.problem).toContain("reaches outside module shop/checkout");
    });

    it("finds a product package that uses another product or a module", () => {
        write(
            "products/admin/shared/src/api/client.ts",
            'import { ShopApi } from "@acme-qa/shop";\nimport "../../../shop/shared/src/index";\n',
        );
        write("products/shop/shared/src/data/carts.ts", 'import { x } from "../../../modules/checkout/api/helpers";\n');
        expect(problems()).toEqual([
            "products/admin/shared/src/api/client.ts:1 @acme-qa/shop",
            "products/admin/shared/src/api/client.ts:2 ../../../shop/shared/src/index",
            "products/shop/shared/src/data/carts.ts:1 ../../../modules/checkout/api/helpers",
        ]);
    });

    it("finds an organization package that uses a product, and deep imports into packages", () => {
        write("packages/qa-config/src/env.ts", 'import { loadShopConfig } from "@acme-qa/shop";\n');
        write(
            "products/shop/modules/search/ui/find.spec.ts",
            'import { HttpClient } from "@acme-qa/qa-config/src/http";\n',
        );
        expect(problems()).toEqual([
            "packages/qa-config/src/env.ts:1 @acme-qa/shop",
            "products/shop/modules/search/ui/find.spec.ts:1 @acme-qa/qa-config/src/http",
        ]);
        expect(findImportViolations(DIR, config)[1].problem).toBe(
            "imports a file inside @acme-qa/qa-config: import from @acme-qa/qa-config itself",
        );
    });

    it("skips node_modules and type declaration files", () => {
        write("packages/qa-config/node_modules/x/index.js", 'require("@acme-qa/shop");\n');
        write("products/shop/modules/checkout/types.d.ts", 'import "@acme-qa/admin";\n');
        expect(problems()).toEqual([]);
    });
});

describe("AutoKit's own templates", () => {
    const PLATFORM = join("test", ".tmp", "imports-templates");
    afterEach(() => rmSync(PLATFORM, { recursive: true, force: true }));

    it("follow the rules: init --platform, add product and add module give no violation", async () => {
        mkdirSync(PLATFORM, { recursive: true });
        await createPlatform(PLATFORM, { scope: "@acme-qa", owners: ["@acme/qa-leads"] });
        await createProduct(PLATFORM, "shop");
        await createModule(PLATFORM, { product: "shop", module: "checkout" });
        expect(findImportViolations(PLATFORM, await readPlatformConfig(PLATFORM))).toEqual([]);
    });
});