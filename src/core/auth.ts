import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { createInterface } from "node:readline/promises";
import { chromium } from "playwright";

export async function saveAuthState(url: string, outFile: string): Promise<void> {
  const browser = await chromium.launch({ headless: false });
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(url);

    const rl = createInterface({ input: process.stdin, output: process.stderr });
    await rl.question("Log in using the browser window, then press Enter here to save the session... ");
    rl.close();

    await mkdir(dirname(outFile), { recursive: true });
    await context.storageState({ path: outFile });
  } finally {
    await browser.close();
  }
}
