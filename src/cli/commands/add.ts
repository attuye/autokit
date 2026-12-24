import type { Command } from "commander";

export function registerAdd(program: Command): void {
  const add = program.command("add").description("Add products and modules to a QA platform (autokit init --platform)");

  add
    .command("product <name>")
    .description("Add a product: its shared package in products/<name>/shared and its .env.example block")
    .action(async (name: string) => {
      const { runAddProduct } = await import("../../modules/platform/addProduct.js");
      await runAddProduct({ cwd: process.cwd(), name });
    });
  add
    .command("module <name>")
    .description("Add a module to a product: products/<product>/modules/<name> with ui/ and api/ example tests")
    .option("--product <name>", "the product (not needed when the platform has one product)")
    .option("--team <name>", "the team that owns the module; created when it is new")
    .option(
      "--team-github <team>",
      "GitHub team of a new team, for CODEOWNERS, e.g. @acme/qa-checkout (the @ is optional)",
    )
    .option("--yes", "no questions: use the flags; no team unless --team is given")
    .action(async (name: string, opts: { product?: string; team?: string; teamGithub?: string; yes?: boolean }) => {
      const { runAddModule } = await import("../../modules/platform/addModule.js");
      await runAddModule({ cwd: process.cwd(), name, ...opts });
    });
}
