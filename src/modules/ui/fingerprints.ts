import { readFile } from "node:fs/promises";
import type { Fingerprint } from "../../core/fingerprint.js";
import type { PageOutcome } from "./generateUi.js";
import type { OutputFile } from "../../core/writeOutputs.js";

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

// Pages scanned now get fresh records; pages not scanned (or failed) keep theirs; pages removed from the config are dropped
export function buildFingerprints(
  outcomes: PageOutcome[],
  existing: FingerprintFile | undefined,
  configPages: string[],
): OutputFile {
  const now = new Date().toISOString();
  const byName = new Map(outcomes.map((o) => [o.page.name, o]));
  const pages: Record<string, PageRecord> = {};

  for (const name of configPages) {
    const o = byName.get(name);
    if (o?.result) {
      const elements: Record<string, ElementRecord> = {};
      for (const m of o.result.members) {
        if (m.fingerprint) elements[m.prop] = { locator: m.locatorCode, fingerprint: m.fingerprint };
      }
      pages[name] = { url: o.page.url, root: o.page.root, auth: !!o.page.authFile, generatedAt: now, elements };
    } else if (existing?.pages[name]) {
      pages[name] = existing.pages[name];
    }
  }

  return { path: FINGERPRINTS_PATH, content: JSON.stringify({ version: 1, pages }, null, 2) + "\n" };
}
