import type { Command } from "commander";

export function registerInit(program: Command): void {
  program
    .command("init")
    .description(
      "Set up AutoKit in this project: config, reporter, .gitignore and session. With --platform: create a QA monorepo for several products",
    )
    .option("--yes", "no questions: use the flags and defaults")
    .option("--base-url <url>", "base URL of the app under test")
    .option("--pages <paths>", "comma-separated page paths, e.g. /dashboard,/settings")
    .option("--login-path <path>", "login page path (means the app needs a login)")
    .option("--auth-pages <paths>", "pages behind login: all (default), none, or comma-separated paths")
    .option("--ai", "use local AI for names and flows")
    .option("--force", "overwrite an existing autokit.ui.json (with --platform: allow other files in the folder)")
    .option("--platform", "create a QA platform: shared packages, products and modules, in this (empty) folder")
    .option("--scope <scope>", "with --platform: npm scope for the repository's packages, e.g. @acme-qa")
    .option(
      "--owners <users>",
      "with --platform: GitHub users or teams who own the shared packages (the @ is optional)",
    )
    .action(
      async (opts: {
        yes?: boolean;
        baseUrl?: string;
        pages?: string;
        loginPath?: string;
        authPages?: string;
        ai?: boolean;
        force?: boolean;
        platform?: boolean;
        scope?: string;
        owners?: string;
      }) => {
        if (opts.platform) {
          const { runInitPlatform } = await import("../../modules/platform/init.js");
          await runInitPlatform({ ...opts, cwd: process.cwd() });
          return;
        }
        const { runInit } = await import("../../modules/init/init.js");
        await runInit({ ...opts, cwd: process.cwd() });
      },
    );
}
