import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { CONFIG_NAMES } from "../doctor/checks.js";
import { buildUiConfig, normalizePath, parseAuthPages, parsePages } from "./configFile.js";
import { addReporter, ensureGitignore, ensureRetries } from "./editors.js";

export interface InitOptions {
  cwd: string;
  yes?: boolean;
  force?: boolean;
  baseUrl?: string;
  pages?: string;
  loginPath?: string;
  authPages?: string;
  ai?: boolean;
}

export async function runInit(opts: InitOptions): Promise<void> {
  const rl = opts.yes ? undefined : createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q: string, def = "") => {
    if (!rl) return def;
    const a = (await rl.question(def ? `${q} (${def}): ` : `${q}: `)).trim();
    return a || def;
  };
  const confirm = async (q: string, defYes: boolean) => {
    if (!rl) return defYes;
    const a = (await rl.question(`${q} ${defYes ? "(Y/n)" : "(y/N)"}: `)).trim().toLowerCase();
    return a ? a.startsWith("y") : defYes;
  };

  try {
    // 1. Questions (or flags)
    let baseUrl = opts.baseUrl ?? (await ask("Base URL of the app under test"));
    while (!/^https?:\/\//.test(baseUrl)) {
      if (!rl) throw new Error("--base-url must be a full URL starting with http:// or https://");
      baseUrl = await ask("Please enter a full URL, e.g. https://staging.myapp.com");
    }
    const needsLogin =
      opts.loginPath !== undefined || (!opts.yes && (await confirm("Does the app need a login?", false)));
    const loginPath = needsLogin
      ? normalizePath(opts.loginPath ?? (await ask("Login page path", "/login")))
      : undefined;
    const pages = parsePages(opts.pages ?? (await ask("Pages to scan, comma-separated", "/")));
    const authPages = loginPath
      ? parseAuthPages(opts.authPages ?? (await ask("Which of these pages need login? all, none, or paths", "all")))
      : undefined;
    const ai = opts.ai ?? (!opts.yes && (await confirm("Use local AI (Ollama) for better names and flows?", false)));
    console.log("");

    // 2. autokit.ui.json
    const cfgPath = join(opts.cwd, "autokit.ui.json");
    const config = buildUiConfig({ baseUrl, loginPath, pages, authPages, ai });
    if (
      existsSync(cfgPath) &&
      !opts.force &&
      !(await confirm("autokit.ui.json already exists. Overwrite it?", false))
    ) {
      console.log("• kept the existing autokit.ui.json");
    } else {
      writeFileSync(cfgPath, JSON.stringify(config, null, 2) + "\n");
      console.log(`✔ autokit.ui.json (${config.pages.length} page(s))`);
    }

    // 3. playwright.config: reporter + retries
    const pwConfig = CONFIG_NAMES.map((n) => join(opts.cwd, n)).find(existsSync);
    if (!pwConfig) {
      console.log('⚠ No playwright.config found: later, add ["@attuye/autokit/reporter"] to its reporter');
    } else if (await confirm(`Add the AutoKit reporter and retries to ${basename(pwConfig)}?`, true)) {
      const original = readFileSync(pwConfig, "utf8");
      const rep = addReporter(original);
      const ret = ensureRetries(rep.text);
      if (ret.text !== original) writeFileSync(pwConfig, ret.text);

      if (rep.status === "added") console.log("✔ added the AutoKit reporter");
      else if (rep.status === "already") console.log("• the AutoKit reporter is already configured");
      else console.log('⚠ could not edit the reporter automatically: add ["@attuye/autokit/reporter"] to it');

      if (ret.status === "added") console.log("✔ added retries: 1");
      else if (ret.status === "present")
        console.log(`• retries already set: ${ret.value} (make sure it is at least 1 where you collect history)`);
      else console.log("⚠ could not add retries automatically: set retries: 1");
    }

    // 4. .gitignore
    const giPath = join(opts.cwd, ".gitignore");
    const gi = ensureGitignore(existsSync(giPath) ? readFileSync(giPath, "utf8") : "");
    if (gi.status === "added") {
      writeFileSync(giPath, gi.text);
      console.log("✔ added .autokit/ to .gitignore");
    } else {
      console.log("• .autokit/ is already in .gitignore");
    }

    // 5. Session
    if (loginPath) {
      const url = baseUrl.replace(/\/$/, "") + loginPath;
      if (rl && (await confirm("Log in now to save a session?", true))) {
        rl.close(); // free the terminal for the login prompt
        const { saveAuthState } = await import("../../core/auth.js");
        await saveAuthState(url, join(opts.cwd, ".autokit", "auth.json"));
        console.log("✔ session saved to .autokit/auth.json");
      } else {
        console.log(`• later, save a session with: autokit login ${url}`);
      }
    }

    console.log("\nNext:");
    console.log("  autokit gen-ui     generate page objects, fixtures and specs");
    console.log("  autokit doctor     check the setup");
  } finally {
    rl?.close();
  }
}
