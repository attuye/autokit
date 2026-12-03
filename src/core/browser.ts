import { chromium, type Page } from "playwright";

export async function withPage<T>(
  url: string,
  fn: (page: Page) => Promise<T>,
  opts: { headed?: boolean } = {}
): Promise<T> {
  const browser = await chromium.launch({ headless: !opts.headed });
  try {
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
    return await fn(page);
  } finally {
    await browser.close();
  }
}