import { existsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { templatesDir } from "../../core/templates.js";
import {
  addModule,
  addTeam,
  findPlatformRoot,
  isValidGithub,
  normalizeGithub,
  PLATFORM_CONFIG,
  type PlatformConfig,
  readPlatformConfig,
  writePlatformConfig,
} from "./config.js";
import { copyTemplate } from "./copyTemplate.js";
import { moduleReplacements, productReplacements } from "./naming.js";
import { type SyncState, syncNote, syncPlatform } from "./sync.js";

export interface ModuleRequest {
  product: string;
  module: string;
  team?: string; // the owner; created when it is not in "teams" yet
  teamGithub?: string; // only used when the team is created
}

export interface AddModuleResult {
  product: string;
  module: string;
  project: string; // the Playwright project, e.g. shop-checkout
  team?: string;
  teamCreated: boolean;
  created: string[]; // relative to the platform root
  codeowners: SyncState;
}

// Playwright project names join product and module with "-", so "a-b" + "c" and "a" + "b-c" would clash
function checkProjectName(config: PlatformConfig, product: string, module: string): void {
  const project = `${product}-${module}`;
  for (const [p, { modules }] of Object.entries(config.products)) {
    for (const m of Object.keys(modules)) {
      if (`${p}-${m}` === project) {
        throw new Error(
          `Module "${product}/${module}" would share the Playwright project name "${project}" with "${p}/${m}". Choose another module name.`,
        );
      }
    }
  }
}

// Creates products/<product>/modules/<module> from the module template and registers it (and a new team)
export async function createModule(root: string, request: ModuleRequest): Promise<AddModuleResult> {
  const { product, module, team, teamGithub } = request;
  let config = await readPlatformConfig(root);

  // Every check runs before anything is written
  const teamCreated = team !== undefined && !config.teams[team];
  if (teamCreated) config = addTeam(config, team, teamGithub || undefined);
  const withModule = addModule(config, product, module, team); // names, product, repeats and team
  checkProjectName(config, product, module); // against the modules that were there before
  config = withModule;
  const relative = `products/${product}/modules/${module}`;
  const folder = join(root, relative);
  if (existsSync(folder)) {
    throw new Error(
      `${relative} already exists but is not in ${PLATFORM_CONFIG}. Move or delete the folder, or add the module to ${PLATFORM_CONFIG} by hand.`,
    );
  }

  const replacements = { "@scope": config.scope, ...productReplacements(product), ...moduleReplacements(module) };
  const copied = await copyTemplate(join(templatesDir(), "platform", "module"), folder, replacements);
  await writePlatformConfig(root, config); // last: the config only names modules whose files exist
  const { codeowners } = await syncPlatform(root);

  return {
    product,
    module,
    project: `${product}-${module}`,
    team,
    teamCreated,
    created: copied.created.map((f) => `${relative}/${f}`),
    codeowners,
  };
}

export interface AddModuleOptions {
  cwd: string;
  name: string;
  product?: string;
  team?: string;
  teamGithub?: string;
  yes?: boolean;
}

export async function runAddModule(opts: AddModuleOptions): Promise<void> {
  const root = findPlatformRoot(opts.cwd);
  const config = await readPlatformConfig(root);
  const products = Object.keys(config.products);
  if (!products.length) {
    throw new Error(`This platform has no products yet. Add one first: autokit add product <name>`);
  }

  const rl = opts.yes ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q: string, def = "") => {
    if (!rl) return def;
    const a = (await rl.question(def ? `${q} (${def}): ` : `${q}: `)).trim();
    return a || def;
  };

  try {
    // Product: the flag, the only product, or a question
    let product = opts.product?.trim();
    if (!product && products.length === 1) product = products[0];
    if (!product) {
      if (!rl) throw new Error(`Which product? Add --product (products: ${products.join(", ")})`);
      product = await ask(`Product (${products.join(", ")})`);
    }

    // Team: the flag, or a question that may be left empty (no owner yet)
    const teams = Object.keys(config.teams);
    let team = opts.team?.trim();
    if (team === undefined && rl) {
      const known = teams.length ? ` (${teams.join(", ")}, or a new name)` : "";
      team = await ask(`Team that owns this module${known}; empty for none`);
    }
    team = team || undefined;

    // A new team gets its GitHub team for CODEOWNERS: the flag, or a question that may be left empty
    let teamGithub = opts.teamGithub === undefined ? undefined : normalizeGithub(opts.teamGithub);
    if (team && !config.teams[team] && teamGithub === undefined && rl) {
      // The example uses the owners' GitHub organization when there is one: @acme/qa-leads → @acme/<team>
      const org = config.owners.find((o) => o.includes("/"))?.split("/")[0] ?? "@your-org";

      teamGithub = normalizeGithub(await ask(`GitHub team for "${team}", e.g. ${org}/${team}; empty to add it later`));
      while (teamGithub && !isValidGithub(teamGithub)) {
        teamGithub = normalizeGithub(await ask(`Please enter a GitHub @org/team, or leave it empty`));
      }
    }

    const result = await createModule(root, { product, module: opts.name.trim(), team, teamGithub });

    console.log(`✔ Added module ${result.product}/${result.module}`);
    console.log(`    products/${result.product}/modules/${result.module}/   ui/ and api/ example tests, README.md`);
    console.log(`    ${PLATFORM_CONFIG}`);
    if (result.teamCreated) {
      const github = teamGithub ? ` (${teamGithub})` : ": no GitHub team yet, add it in " + PLATFORM_CONFIG;
      console.log(`• created team ${result.team}${github}`);
    } else if (result.team) {
      console.log(`• owned by team ${result.team}`);
      if (teamGithub) console.log(`• --team-github not used: team ${result.team} already exists`);
    } else {
      console.log(`• no owning team yet: set "team" for this module in ${PLATFORM_CONFIG}`);
    }
    const note = syncNote(result.codeowners);
    if (note) console.log(note);

    console.log(`
Next steps:
  replace the example tests in products/${result.product}/modules/${result.module}/ with real ones
  npx playwright test --project=${result.project}`);
  } finally {
    rl?.close();
  }
}
