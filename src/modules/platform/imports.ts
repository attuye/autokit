import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { PlatformConfig } from "./config.js";

// The dependency rules: every import points down a level, never sideways or up.
//   module tests            → their own product's package, organization packages
//   product shared package  → organization packages
//   organization packages   → other organization packages
// Packages from npm are always allowed.
export interface ImportViolation {
    file: string; // relative to the platform root, with /
    line: number;
    specifier: string;
    problem: string;
}

interface Unit {
    folder: string; // the folder relative imports must stay inside
    label: string;
    allowed: Set<string>; // the platform's own packages it may import
    advice: string;
}

const SOURCE = /\.(ts|tsx|mts|cts|js|mjs|cjs)$/;
const SKIP = new Set(["node_modules", "dist", "test-results", "playwright-report", "blob-report", ".autokit", ".git"]);

function sourceFiles(dir: string): string[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : sourceFiles(full);
        return SOURCE.test(entry.name) && !entry.name.endsWith(".d.ts") ? [full] : [];
    });
}

const folders = (dir: string) =>
    existsSync(dir)
        ? readdirSync(dir, { withFileTypes: true })
            .filter((e) => e.isDirectory())
            .map((e) => e.name)
        : [];

// Comments are blanked out (newlines kept, so line numbers stay right): a commented-out import is not an import
function blankComments(text: string): string {
    const blank = (m: string) => m.replace(/[^\n]/g, " ");
    return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/^\s*\/\/.*$/gm, blank);
}

const IMPORT_PATTERNS = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*["']([^"']+)["']/g, // import x from "a", export { y } from "a"
    /\bimport\s*["']([^"']+)["']/g, // import "a"
    /\b(?:import|require)\s*\(\s*["']([^"']+)["']\s*\)/g, // import("a"), require("a")
];

export function findImports(text: string): { specifier: string; line: number }[] {
    const code = blankComments(text);
    const found: { specifier: string; line: number; at: number }[] = [];
    for (const pattern of IMPORT_PATTERNS) {
        for (const m of code.matchAll(pattern)) {
            const at = m.index + m[0].lastIndexOf(m[1]);
            found.push({ specifier: m[1], line: code.slice(0, at).split("\n").length, at });
        }
    }
    return found.sort((a, b) => a.at - b.at).map(({ specifier, line }) => ({ specifier, line }));
}

export function findImportViolations(platformRoot: string, config: PlatformConfig): ImportViolation[] {
    const root = resolve(platformRoot); // absolute, to compare with resolved relative imports
    const scope = config.scope;
    const orgPackages = folders(join(root, "packages")).map((p) => `${scope}/${p}`);
    const units: Unit[] = [];

    for (const pkg of folders(join(root, "packages"))) {
        units.push({
            folder: join(root, "packages", pkg),
            label: `organization package ${scope}/${pkg}`,
            allowed: new Set(orgPackages),
            advice: "organization packages stay generic: they may only use npm packages and each other",
        });
    }
    for (const product of Object.keys(config.products)) {
        const own = `${scope}/${product}`;
        units.push({
            folder: join(root, "products", product, "shared"),
            label: own,
            allowed: new Set([...orgPackages, own]),
            advice: `a product's package may only use the organization packages; move code both products need to packages/`,
        });
        for (const module of folders(join(root, "products", product, "modules"))) {
            units.push({
                folder: join(root, "products", product, "modules", module),
                label: `module ${product}/${module}`,
                allowed: new Set([...orgPackages, own]),
                advice: `a module may only use ${own} and the organization packages; move shared code to ${own}`,
            });
        }
    }

    const violations: ImportViolation[] = [];
    for (const unit of units) {
        for (const file of sourceFiles(unit.folder)) {
            const rel = relative(root, file).split(sep).join("/");
            for (const { specifier, line } of findImports(readFileSync(file, "utf8"))) {
                let problem: string | undefined;
                if (specifier.startsWith(".")) {
                    const target = resolve(dirname(file), specifier);
                    if (target !== unit.folder && !target.startsWith(unit.folder + sep)) {
                        problem = `reaches outside ${unit.label}: ${unit.advice}`;
                    }
                } else if (specifier === scope || specifier.startsWith(`${scope}/`)) {
                    const name = specifier.split("/").slice(0, 2).join("/");
                    if (!unit.allowed.has(name)) problem = unit.advice;
                    else if (name !== specifier) problem = `imports a file inside ${name}: import from ${name} itself`;
                }
                if (problem) violations.push({ file: rel, line, specifier, problem });
            }
        }
    }
    return violations.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
}