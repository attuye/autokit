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
}