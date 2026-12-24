import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

export const PLATFORM_CONFIG = "autokit.platform.json";

export interface PlatformModule {
  team?: string; // owner, a key of "teams"
}

export interface PlatformProduct {
  layout: "single-api"; // one backend for all modules; "services" (one per module) comes later
  modules: Record<string, PlatformModule>;
}

export interface PlatformTeam {
  github?: string; // the GitHub team used in CODEOWNERS, e.g. @acme/qa-team-a
}

export interface PlatformConfig {
  scope: string; // npm scope of the repository's packages, e.g. @acme-qa
  owners: string[]; // GitHub users or teams who own packages/ (the shared code)
  teams: Record<string, PlatformTeam>;
  products: Record<string, PlatformProduct>;
}

// Product, module and team names become folder names, Playwright project names (product1-order)
// and environment variable prefixes (PRODUCT1_), so they are kept simple
const NAME = /^[a-z][a-z0-9-]*$/;
const SCOPE = /^@[a-z0-9][a-z0-9._-]*$/;
const GITHUB = /^@[A-Za-z0-9][A-Za-z0-9-]*(\/[A-Za-z0-9._-]+)?$/; // @user or @org/team

const isValidName = (name: string) => NAME.test(name);
export const isValidScope = (scope: string) => SCOPE.test(scope);
export const isValidGithub = (handle: string) => GITHUB.test(handle);

// "acme/qa" → "@acme/qa": the @ is optional on the command line, where PowerShell would read @acme as a variable
export const normalizeGithub = (handle: string) => {
  const h = handle.trim();
  return h && !h.startsWith("@") ? `@${h}` : h;
};

export class PlatformConfigError extends Error {
  constructor(
    readonly file: string,
    readonly problems: string[],
  ) {
    super(
      `${file} has ${problems.length === 1 ? "a problem" : `${problems.length} problems`}:\n  - ${problems.join("\n  - ")}`,
    );
    this.name = "PlatformConfigError";
  }
}

export function newPlatformConfig(scope: string, owners: string[]): PlatformConfig {
  return { scope, owners, teams: {}, products: {} };
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

// Lists every problem at once, so one run of a command shows all of them
export function validatePlatformConfig(value: unknown): string[] {
  if (!isObject(value)) return ["the file must contain a JSON object"];
  const problems: string[] = [];

  if (typeof value.scope !== "string" || !isValidScope(value.scope)) {
    problems.push(`"scope" must be an npm scope like "@acme-qa" (lowercase), got ${JSON.stringify(value.scope)}`);
  }
  if (!Array.isArray(value.owners) || value.owners.length === 0) {
    problems.push(`"owners" must list at least one GitHub user or team, e.g. ["@acme/qa-leads"]`);
  } else {
    for (const o of value.owners) {
      if (typeof o !== "string" || !isValidGithub(o))
        problems.push(`"owners": ${JSON.stringify(o)} is not a GitHub @user or @org/team`);
    }
  }

  const teams = isObject(value.teams) ? value.teams : undefined;
  if (!teams) problems.push(`"teams" must be an object (it may be empty: {})`);
  for (const [name, team] of Object.entries(teams ?? {})) {
    if (!isValidName(name)) problems.push(`team "${name}": names use lowercase letters, digits and hyphens`);
    if (!isObject(team)) problems.push(`team "${name}" must be an object`);
    else if (team.github !== undefined && (typeof team.github !== "string" || !isValidGithub(team.github))) {
      problems.push(`team "${name}": "github" must be an @org/team, got ${JSON.stringify(team.github)}`);
    }
  }

  if (!isObject(value.products)) problems.push(`"products" must be an object (it may be empty: {})`);
  for (const [name, product] of Object.entries(isObject(value.products) ? value.products : {})) {
    if (!isValidName(name)) problems.push(`product "${name}": names use lowercase letters, digits and hyphens`);
    if (!isObject(product)) {
      problems.push(`product "${name}" must be an object`);
      continue;
    }
    if (product.layout !== "single-api") {
      problems.push(`product "${name}": "layout" must be "single-api", got ${JSON.stringify(product.layout)}`);
    }
    if (!isObject(product.modules)) {
      problems.push(`product "${name}": "modules" must be an object (it may be empty: {})`);
      continue;
    }
    for (const [mod, module] of Object.entries(product.modules)) {
      const where = `module "${name}/${mod}"`;
      if (!isValidName(mod)) problems.push(`${where}: names use lowercase letters, digits and hyphens`);
      if (!isObject(module)) problems.push(`${where} must be an object`);
      else if (module.team !== undefined && !(typeof module.team === "string" && teams && module.team in teams)) {
        problems.push(`${where}: team ${JSON.stringify(module.team)} is not in "teams"`);
      }
    }
  }
  return problems;
}

const platformConfigPath = (dir: string) => join(dir, PLATFORM_CONFIG);

// The folder with autokit.platform.json: this one or a parent, so the add commands work from any subfolder
export function findPlatformRoot(start: string): string {
  let dir = resolve(start);
  for (;;) {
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

export async function readPlatformConfig(dir: string): Promise<PlatformConfig> {
  const file = platformConfigPath(dir);
  if (!existsSync(file)) {
    throw new Error(`No ${PLATFORM_CONFIG} in ${dir}. Run "autokit init --platform" to create a QA platform here.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    throw new PlatformConfigError(file, [`not valid JSON: ${(e as Error).message}`]);
  }
  const problems = validatePlatformConfig(value);
  if (problems.length) throw new PlatformConfigError(file, problems);
  return value as PlatformConfig;
}

// Fixed key order and sorted names, so the file diffs cleanly in pull requests
export async function writePlatformConfig(dir: string, config: PlatformConfig): Promise<void> {
  const sorted = <T>(record: Record<string, T>) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
  const ordered: PlatformConfig = {
    scope: config.scope,
    owners: config.owners,
    teams: sorted(config.teams),
    products: sorted(
      Object.fromEntries(
        Object.entries(config.products).map(([name, p]) => [name, { layout: p.layout, modules: sorted(p.modules) }]),
      ),
    ),
  };
  await writeFile(platformConfigPath(dir), `${JSON.stringify(ordered, null, 2)}\n`);
}

// ---------- Changes made by the add commands: each returns a new config and leaves the old one as it was ----------

function checkName(kind: string, name: string): void {
  if (!isValidName(name)) {
    throw new Error(
      `${kind} name "${name}" is not valid: use lowercase letters, digits and hyphens, starting with a letter`,
    );
  }
}

export function addProduct(config: PlatformConfig, product: string): PlatformConfig {
  checkName("Product", product);
  if (config.products[product]) throw new Error(`Product "${product}" already exists`);
  return { ...config, products: { ...config.products, [product]: { layout: "single-api", modules: {} } } };
}

export function addTeam(config: PlatformConfig, team: string, github?: string): PlatformConfig {
  checkName("Team", team);
  if (config.teams[team]) throw new Error(`Team "${team}" already exists`);
  if (github !== undefined && !isValidGithub(github)) {
    throw new Error(`"${github}" is not a GitHub team: use @org/team or @user`);
  }
  return { ...config, teams: { ...config.teams, [team]: github ? { github } : {} } };
}

export function addModule(config: PlatformConfig, product: string, module: string, team?: string): PlatformConfig {
  checkName("Module", module);
  const existing = config.products[product];
  if (!existing) {
    const known = Object.keys(config.products).join(", ") || "none yet";
    throw new Error(
      `No product "${product}" (products: ${known}). Add it first with "autokit add product ${product}".`,
    );
  }
  if (existing.modules[module]) throw new Error(`Module "${product}/${module}" already exists`);
  if (team !== undefined && !config.teams[team]) throw new Error(`No team "${team}" in ${PLATFORM_CONFIG}`);
  const modules = { ...existing.modules, [module]: team ? { team } : {} };
  return { ...config, products: { ...config.products, [product]: { ...existing, modules } } };
}
