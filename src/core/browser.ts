import { existsSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";

export interface PageOptions {
  headed?: boolean;
  authFile?: string;
  timeout?: number;
  failOnRedirect?: boolean;
  browser?: Browser; // reuse a running browser instead of launching one
}

export async function withPage<T>(url: string, fn: (page: Page) => Promise<T>, opts: PageOptions = {}): Promise<T> {
  if (opts.authFile && !existsSync(opts.authFile)) {
    throw new Error(`Auth file not found: ${opts.authFile}. Run "autokit login <url>" first.`);
  }

  const ownBrowser = !opts.browser;
  const browser = opts.browser ?? (await chromium.launch({ headless: !opts.headed }));
  try {
    // A fresh context per page, so sessions never leak between pages
    const context = await browser.newContext({ storageState: opts.authFile });
    try {
      const page = await context.newPage();
      const timeout = opts.timeout ?? 60_000;
      const response = await page.goto(url, { waitUntil: "load", timeout });
      if (response && response.status() >= 400) throw new Error(`${url} returned HTTP ${response.status()}`);
      await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => {});

      if (isRedirected(url, page.url())) {
        const msg = `Redirected to ${page.url()}. If that's a login page, your session is missing or expired.`;
        if (opts.failOnRedirect) throw new Error(`${msg} Run "autokit login" and check the auth path in your config.`);
        console.error(`⚠ ${msg}`);
      }
      return await fn(page);
    } finally {
      await context.close();
    }
  } finally {
    if (ownBrowser) await browser.close(); // only close what we launched
  }
}

function isRedirected(requested: string, actual: string): boolean {
  const norm = (u: string) => {
    const x = new URL(u);
    return x.origin + x.pathname.replace(/\/$/, "");
  };
  return norm(requested) !== norm(actual);
}
