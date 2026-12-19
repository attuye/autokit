import { PLATFORM_CONFIG, type PlatformConfig } from "./config.js";

// One Playwright project per module, named <product>-<module> as platformProjects() names them
export interface PlatformProject {
  project: string;
  product: string;
  module: string;
  team?: string;
}

// Each list matches any of its names; lists of different kinds must all match (product AND team)
export interface ProjectFilter {
  products?: string[];
  modules?: string[];
  teams?: string[];
}

export function listProjects(config: PlatformConfig): PlatformProject[] {
  return Object.entries(config.products)
    .flatMap(([product, { modules }]) =>
      Object.entries(modules).map(([module, { team }]) => ({ project: `${product}-${module}`, product, module, team })),
    )
    .sort((a, b) => a.project.localeCompare(b.project));
}

// A name that matches nothing is a typo, not an empty selection: it stops the run instead of running nothing
function checkNames(kind: string, names: string[] | undefined, known: string[]): void {
  const unknown = (names ?? []).filter((n) => !known.includes(n));
  if (unknown.length) {
    const list = known.length ? known.join(", ") : "none yet";
    throw new Error(`No ${kind} ${unknown.map((n) => `"${n}"`).join(", ")} in ${PLATFORM_CONFIG} (${kind}s: ${list})`);
  }
}

export function selectProjects(config: PlatformConfig, filter: ProjectFilter): PlatformProject[] {
  const all = listProjects(config);
  checkNames("product", filter.products, Object.keys(config.products));
  checkNames("module", filter.modules, [...new Set(all.map((p) => p.module))]);
  checkNames("team", filter.teams, Object.keys(config.teams));

  const matches = (names: string[] | undefined, value: string | undefined) =>
    !names?.length || (value !== undefined && names.includes(value));
  return all.filter(
    (p) => matches(filter.products, p.product) && matches(filter.modules, p.module) && matches(filter.teams, p.team),
  );
}

// Files that every test depends on: a change runs everything
const EVERYTHING = new Set([
  PLATFORM_CONFIG,
  "playwright.config.ts",
  "package.json",
  "package-lock.json",
  "tsconfig.json",
]);

export interface AffectedProjects {
  projects: PlatformProject[];
  everything?: string; // the changed file that made every module run
}

// The modules a set of changed files can affect, by the dependency rules: a module depends on its own folder,
// its product's shared package and the organization packages, and nothing else
export function affectedProjects(config: PlatformConfig, changedFiles: string[]): AffectedProjects {
  const all = listProjects(config);
  const hit = new Set<string>();

  for (const raw of changedFiles) {
    const file = raw.replace(/\\/g, "/").replace(/^\.\//, "");
    if (EVERYTHING.has(file) || file.startsWith("packages/")) return { projects: all, everything: file };

    const [top, product, area, module] = file.split("/");
    if (top !== "products" || !config.products[product]) continue;
    if (area === "shared") all.filter((p) => p.product === product).forEach((p) => hit.add(p.project));
    if (area === "modules" && module) {
      const project = `${product}-${module}`;
      if (all.some((p) => p.project === project)) hit.add(project);
    }
  }
  return { projects: all.filter((p) => hit.has(p.project)) };
}
