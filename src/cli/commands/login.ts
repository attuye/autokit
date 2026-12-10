import type { Command } from "commander";

export function registerLogin(program: Command): void {
    program
        .command("login")
        .description("Open a browser, log in manually, and save the session")
        .argument("<url>", "login page of your app")
        .option("-o, --out <file>", "where to save the session", ".autokit/auth.json")
        .action(async (url: string, opts: { out: string }) => {
            const { saveAuthState } = await import("../../core/auth.js");
            await saveAuthState(url, opts.out);
            console.error(`✔ Session saved to ${opts.out}`);
        });
}