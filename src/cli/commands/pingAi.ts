import type { Command } from "commander";

export function registerPingAi(program: Command): void {
    program
        .command("ping-ai")
        .description("Check the AI provider is reachable")
        .action(async () => {
            const { getProvider } = await import("../../core/aiProvider.js");
            const reply = await getProvider().generate("Reply with just: OK");
            console.log(reply.trim());
        });
}