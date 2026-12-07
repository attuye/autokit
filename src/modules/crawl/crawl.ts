import { existsSync } from "node:fs";
import { chromium } from "playwright";
import { readElements } from "../../core/domReader.js";
import { normalize, skipReason, templateOf, type CrawlScope, type SkipReason } from "./urls.js";

export interface CrawledPage {
    url: string;
    path: string;
    template: string;
    title: string;
    depth: number;
    elements: number;
    isLogin: boolean;
    similar: number; // other URLs with the same template that weren't visited
}

export interface CrawlOptions {
    maxPages: number;
    maxDepth: number;
    scope: CrawlScope;
    authFile?: string;
    headed?: boolean;
    timeout?: number;
    onPage?: (page: CrawledPage) => void;
}

export interface CrawlResult {
    pages: CrawledPage[];
    skipped: Record<string, number>; // reason → number of unique URLs
    notes: string[];
}

// Plain-JS string: tsx helpers don't exist inside the browser
const LINKS_SCRIPT = `Array.from(document.querySelectorAll("a[href]")).map((a) => ({
  href: a.href,
  text: (a.textContent || "").trim().slice(0, 60),
}))`;

export async function crawl(start: string, opts: CrawlOptions): Promise<CrawlResult> {
    if (opts.authFile && !existsSync(opts.authFile)) {
        throw new Error(`Auth file not found: ${opts.authFile}. Run "autokit login <url>" first.`);
    }
    const startUrl = normalize(start);
    if (!startUrl) throw new Error(`Not a valid http(s) URL: ${start}`);

    const skipped = new Map<string, Set<string>>();
    const skip = (reason: SkipReason | "error" | "redirect", url: string) => {
        if (!skipped.has(reason)) skipped.set(reason, new Set());
        skipped.get(reason)!.add(url);
    };

    const notes: string[] = [];
    const pages: CrawledPage[] = [];
    const byTemplate = new Map<string, CrawledPage>();
    const queued = new Set<string>();
    const queue: { url: URL; depth: number }[] = [];
    const enqueue = (u: URL, depth: number) => {
        const key = u.origin + (u.pathname.replace(/\/+$/, "") || "/");
        if (queued.has(key)) return;
        queued.add(key);
        queue.push({ url: u, depth });
    };
    enqueue(startUrl, 0);

    const browser = await chromium.launch({ headless: !opts.headed });
    try {
        const context = await browser.newContext({ storageState: opts.authFile });
        const page = await context.newPage();

        while (queue.length && pages.length < opts.maxPages) {
            const { url, depth } = queue.shift()!;
            const template = templateOf(url.pathname);
            const seen = byTemplate.get(template);
            if (seen) {
                seen.similar++; // same page type with other data: don't visit again
                continue;
            }

            let response;
            try {
                response = await page.goto(url.toString(), { waitUntil: "load", timeout: opts.timeout ?? 30_000 });
                await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => { });
            } catch (err) {
                skip("error", url.pathname);
                notes.push(`${url.pathname}: ${(err as Error).message.split("\n")[0]}`);
                continue;
            }
            if (response && response.status() >= 400) {
                skip("error", url.pathname);
                notes.push(`${url.pathname}: HTTP ${response.status()}`);
                continue;
            }

            const final = new URL(page.url());
            if (final.origin + final.pathname !== url.origin + url.pathname) {
                skip("redirect", url.pathname);
                notes.push(`${url.pathname} redirected to ${final.pathname}${opts.authFile ? "" : " (needs login? use --auth)"}`);
                if (!skipReason(final, "", opts.scope)) enqueue(final, depth); // e.g. discover the login page itself
                continue;
            }

            const elements = await readElements(page).catch(() => []);
            const crawled: CrawledPage = {
                url: url.toString(),
                path: url.pathname,
                template,
                title: (await page.title()).slice(0, 80),
                depth,
                elements: elements.length,
                isLogin: elements.some((e) => e.type === "password"),
                similar: 0,
            };
            pages.push(crawled);
            byTemplate.set(template, crawled);
            opts.onPage?.(crawled);

            if (depth >= opts.maxDepth) continue;
            const links = (await page.evaluate(LINKS_SCRIPT)) as { href: string; text: string }[];
            for (const link of links) {
                const next = normalize(link.href);
                if (!next) continue;
                const reason = skipReason(next, link.text, opts.scope);
                if (reason) skip(reason, next.toString());
                else enqueue(next, depth + 1);
            }
        }

        if (queue.length) notes.push(`Stopped at --max-pages ${opts.maxPages}: ${queue.length} more link(s) not visited`);
    } finally {
        await browser.close();
    }

    return { pages, skipped: Object.fromEntries([...skipped].map(([k, v]) => [k, v.size])), notes };
}