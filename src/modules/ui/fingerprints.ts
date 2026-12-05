import { readFile } from "node:fs/promises";
import type { Fingerprint } from "../../core/fingerprint.js";
import type { PageOutcome, UiFile } from "./generateUi.js";

export interface ElementRecord {
  locator: string;
  fingerprint: Fingerprint;
}

export interface PageRecord {
  url: string;
  root?: string;
  auth: boolean;
  generatedAt: string;
  elements: Record<string, ElementRecord>;
}

export interface FingerprintFile {
  version: 1;
  pages: Record<string, PageRecord>;
}

export const FINGERPRINTS_PATH = "pages/fingerprints.json";

export async function readFingerprints(file: string): Promise<FingerprintFile | undefined> {
  try {
    const data = JSON.parse(await readFile(file, "utf8"));
    return data?.version === 1 ? (data as FingerprintFile) : undefined;
  } catch {
    return undefined; // missing or unreadable: start fresh
  }
}

export function buildFingerprints(outcomes: PageOutcome[], existing?: FingerprintFile): UiFile {
  const now = new Date().toISOString();
  const pages: Record<string, PageRecord> = {};

  for (const o of outcomes) {
    if (o.result) {
      const elements: Record<string, ElementRecord> = {};
      for (const m of o.result.members) {
        if (m.fingerprint) elements[m.prop] = { locator: m.locatorCode, fingerprint: m.fingerprint };
      }
      pages[o.page.name] = { url: o.page.url, root: o.page.root, auth: !!o.page.authFile, generatedAt: now, elements };
    } else if (existing?.pages[o.page.name]) {
      pages[o.page.name] = existing.pages[o.page.name]; // page failed this run: keep the last good record
    }
    // Pages no longer in the config are dropped
  }

  return { path: FINGERPRINTS_PATH, content: JSON.stringify({ version: 1, pages }, null, 2) + "\n" };
}