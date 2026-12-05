import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { classNameFromUrl } from "../page_objects/generate.js";

export interface UiPageConfig {
  name?: string;           // class name, e.g. LoginPage (derived from the URL if omitted)
  path?: string;           // joined with baseUrl
  url?: string;            // full URL, instead of path
  root?: string;           // CSS selector to scope the scan
  auth?: boolean | string; // false = no session, string = a specific session file
  ai?: boolean;
}

export interface UiConfig {
  baseUrl?: string;
  auth?: string;           // default session for every page
  ai?: boolean;
  timeout?: number;
  pages: UiPageConfig[];
}

export interface ResolvedPage {
  name: string;
  url: string;
  root?: string;
  authFile?: string;
  ai: boolean;
  timeout?: number;
}

const joinUrl = (base: string, path: string) =>
  base.replace(/\/$/, "") + (path.startsWith("/") ? path : `/${path}`);

export async function loadUiConfig(file: string, overrides: { ai?: boolean } = {}): Promise<ResolvedPage[]> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new Error(`Config not found: ${file}`);
  }

  let cfg: UiConfig;
  try {
    cfg = JSON.parse(raw) as UiConfig;
  } catch (e) {
    throw new Error(`Invalid JSON in ${file}: ${(e as Error).message}`);
  }
  if (!Array.isArray(cfg.pages) || cfg.pages.length === 0) {
    throw new Error(`${file}: "pages" must be a non-empty array`);
  }

  const configDir = dirname(resolve(file));
  const names = new Set<string>();

  return cfg.pages.map((p, i) => {
    const where = `${file}: pages[${i}]`;

    let url: string;
    if (p.url) url = p.url;
    else if (p.path && cfg.baseUrl) url = joinUrl(cfg.baseUrl, p.path);
    else throw new Error(`${where} needs "url", or "path" plus a top-level "baseUrl"`);

    const name = p.name ?? classNameFromUrl(url);
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) {
      throw new Error(`${where}: "${name}" is not a valid class name (use PascalCase, e.g. LoginPage)`);
    }
    if (names.has(name)) throw new Error(`${where}: duplicate page name "${name}". Give one of them a "name".`);
    names.add(name);

    // Auth: explicit false wins, a string is a specific file, otherwise the top-level default
    const auth =
      p.auth === false ? undefined
      : typeof p.auth === "string" ? p.auth
      : p.auth === true ? cfg.auth ?? ".autokit/auth.json"
      : cfg.auth;

    return {
      name,
      url,
      root: p.root,
      authFile: auth ? resolve(configDir, auth) : undefined, // relative to the config file
      ai: overrides.ai ?? p.ai ?? cfg.ai ?? false,
      timeout: cfg.timeout,
    };
  });
}