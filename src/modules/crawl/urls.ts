const UNSAFE = /(^|[\/_\-.?=&])(log-?out|sign-?out|delete|remove|destroy|unsubscribe|deactivate|reset)([\/_\-.?=&]|$)/i;
const FILE_EXT = /\.(pdf|zip|gz|rar|7z|png|jpe?g|gif|svg|webp|ico|mp4|mp3|wav|csv|xlsx?|docx?|pptx?|exe|dmg)$/i;
const ID_SEGMENT = /^(\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{24,})$/i;

export interface CrawlScope {
    origin: string;
    pathPrefix: string; // only follow links under this path
    include?: RegExp;
    exclude?: RegExp;
}

export type SkipReason = "external" | "out-of-scope" | "file" | "unsafe" | "excluded" | "not-included";

// Absolute http(s) URL without #fragment, or undefined for mailto:, javascript:, broken links...
export function normalize(href: string, base?: string): URL | undefined {
    try {
        const u = new URL(href, base);
        if (u.protocol !== "http:" && u.protocol !== "https:") return undefined;
        u.hash = "";
        return u;
    } catch {
        return undefined;
    }
}

export function skipReason(u: URL, linkText: string, scope: CrawlScope): SkipReason | undefined {
    if (u.origin !== scope.origin) return "external";
    if (!u.pathname.startsWith(scope.pathPrefix)) return "out-of-scope";
    if (FILE_EXT.test(u.pathname)) return "file";
    // Check the URL and the link text: "Log out" pointing to /session?action=end is still a logout
    if (UNSAFE.test(u.pathname + u.search) || UNSAFE.test(linkText.trim().replace(/\s+/g, "-"))) return "unsafe";
    if (scope.exclude?.test(u.pathname)) return "excluded";
    if (scope.include && !scope.include.test(u.pathname)) return "not-included";
    return undefined;
}

// /customers/42/edit → /customers/:id/edit, so one page per page type is visited
export function templateOf(pathname: string): string {
    const path = pathname.replace(/\/+$/, "") || "/";
    return path.split("/").map((s) => (ID_SEGMENT.test(s) ? ":id" : s)).join("/") || "/";
}