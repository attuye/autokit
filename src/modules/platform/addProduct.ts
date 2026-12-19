import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { templatesDir } from "../../core/templates.js";
import { addProduct, PLATFORM_CONFIG, readPlatformConfig, writePlatformConfig } from "./config.js";
import { applyReplacements, copyTemplate } from "./copyTemplate.js";
import { envPrefix, productReplacements } from "./naming.js";

// The folder with autokit.platform.json: this one or a parent, so the add commands work from any subfolder
export function findPlatformRoot(start: string): string {
    let dir = resolve(start);
    for (; ;) {
        if (existsSync(join(dir, PLATFORM_CONFIG))) return dir;
        const parent = dirname(dir);
        if (parent === dir) {
            throw new Error(
                `No ${PLATFORM_CONFIG} in this folder or any parent. Run "autokit init --platform" to create a QA platform first.`,
            );
        }
        dir = parent;
    }
}

// Adds a product's block to .env.example, once: a block whose first variable is already there is left alone.
// The blank line before the block is added here, so the template needs none (editors tend to strip it)
export async function appendEnvBlock(dir: string, block: string, marker: string): Promise<boolean> {
    const file = join(dir, ".env.example");
    const current = existsSync(file) ? await readFile(file, "utf8") : "";
    if (current.split(/\r?\n/).some((line) => line.trim().startsWith(marker))) return false;
    const eol = current.includes("\r\n") ? "\r\n" : "\n"; // keep the file's own line endings
    const before = current.replace(/(\r?\n)+$/, "");
    const body = `${block.replace(/^(\r?\n)+|(\r?\n)+$/g, "").replace(/\r?\n/g, eol)}${eol}`;
    await writeFile(file, before ? `${before}${eol}${eol}${body}` : body);
    return true;
}

export interface AddProductResult {
    product: string;
    scope: string;
    created: string[]; // relative to the platform root
    envAdded: boolean;
}

// Creates products/<product>/shared from the product template and registers the product
export async function createProduct(root: string, product: string): Promise<AddProductResult> {
    // Checks the name and that the product is new before anything is written
    const config = addProduct(await readPlatformConfig(root), product);
    const folder = join(root, "products", product);
    if (existsSync(folder)) {
        throw new Error(
            `products/${product} already exists but is not in ${PLATFORM_CONFIG}. Move or delete the folder, or add the product to ${PLATFORM_CONFIG} by hand.`,
        );
    }

    const platform = join(templatesDir(), "platform");
    const replacements = { "@scope": config.scope, ...productReplacements(product) };
    const copied = await copyTemplate(join(platform, "product"), folder, replacements);
    const block = applyReplacements(await readFile(join(platform, "product.env"), "utf8"), replacements);
    const envAdded = await appendEnvBlock(root, block, `${envPrefix(product)}_API_BASE_URL=`);
    await writePlatformConfig(root, config); // last: the config only names products whose files exist

    return {
        product,
        scope: config.scope,
        created: copied.created.map((f) => `products/${product}/${f}`),
        envAdded,
    };
}

export async function runAddProduct(opts: { cwd: string; name: string }): Promise<void> {
    const root = findPlatformRoot(opts.cwd);
    const result = await createProduct(root, opts.name.trim());
    const prefix = envPrefix(result.product);

    console.log(`✔ Added product ${result.product} (${result.scope}/${result.product})`);
    console.log(`    products/${result.product}/shared/   config, API clients, fixtures, data and page objects`);
    console.log(`    ${PLATFORM_CONFIG}`);
    if (result.envAdded) console.log(`    .env.example   ${prefix}_API_BASE_URL, ${prefix}_WEB_BASE_URL, admin login`);
    else console.log(`• .env.example already has ${prefix}_ variables: left as it was`);

    console.log(`
Next steps:
  npm install                                  links ${result.scope}/${result.product} into node_modules
  add the ${prefix}_ lines from .env.example to your .env and fill them in
  write ${result.product}'s login in products/${result.product}/shared/src/api/session.ts
  npx autokit add module <name> --product ${result.product}`);
}