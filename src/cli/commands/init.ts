import type { Command } from "commander";

export function registerInit(program: Command): void {
  program
    .command("init")
    .description("Set up AutoKit in this project: config, reporter, .gitignore and session")
    .option("--yes", "no questions: use the flags and defaults")
    .option("--base-url <url>", "base URL of the app under test")
    .option("--pages <paths>", "comma-separated page paths, e.g. /dashboard,/settings")
    .option("--login-path <path>", "login page path (means the app needs a login)")
    .option("--ai", "use local AI for names and flows")
    .option("--force", "overwrite an existing autokit.ui.json")
    .action(
      async (opts: {
        yes?: boolean;
        baseUrl?: string;
        pages?: string;
        loginPath?: string;
        ai?: boolean;
        force?: boolean;
      }) => {
        const { runInit } = await import("../../modules/init/init.js");
        await runInit({ ...opts, cwd: process.cwd() });
      },
    );
}
