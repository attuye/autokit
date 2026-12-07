import { nameFromPath } from "../init/configFile.js";
import type { UiConfig, UiPageConfig } from "../ui/config.js";
import type { CrawledPage } from "./crawl.js";

// Adds discovered pages to the config; existing pages and their settings are never changed
export function mergeIntoConfig(
    existing: UiConfig | undefined,
    pages: CrawledPage[],
    origin: string,
    authPath?: string
): { config: UiConfig; added: UiPageConfig[] } {
    const config: UiConfig = existing
        ? { ...existing, pages: [...existing.pages] }
        : { baseUrl: origin, ...(authPath ? { auth: authPath } : {}), pages: [] };

    const base = new URL(config.baseUrl ?? origin);
    const basePath = base.pathname.replace(/\/$/, "");

    // Site + path, so https://a.com/users and https://b.com/users are different pages
    const pageKey = (p: UiPageConfig) => {
        if (p.url) {
            const u = new URL(p.url);
            return u.origin + u.pathname;
        }
        return base.origin + basePath + (p.path ?? "");
    };

    const knownPaths = new Set(config.pages.map(pageKey));
    const names = new Set(config.pages.map((p) => p.name).filter((n): n is string => !!n));
    const unique = (name: string) => {
        let candidate = name;
        for (let i = 2; names.has(candidate); i++) candidate = name.replace(/Page$/, `${i}Page`);
        names.add(candidate);
        return candidate;
    };

    const added: UiPageConfig[] = [];
    for (const p of pages) {
        const url = new URL(p.url);
        const key = url.origin + url.pathname;
        if (knownPaths.has(key)) continue;
        knownPaths.add(key);

        const underBase = url.origin === base.origin && (basePath === "" || url.pathname === basePath || url.pathname.startsWith(basePath + "/"));
        const entry: UiPageConfig = {
            name: unique(nameFromPath(url.pathname)),
            ...(underBase ? { path: url.pathname.slice(basePath.length) || "/" } : { url: url.origin + url.pathname }),
            ...(p.isLogin ? { auth: false } : {}),
        };
        added.push(entry);
        config.pages.push(entry);
    }
    return { config, added };
}