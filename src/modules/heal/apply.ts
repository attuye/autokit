import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fingerprintOf } from "../../core/fingerprint.js";
import type { FingerprintFile } from "../ui/fingerprints.js";
import type { HealResult } from "./heal.js";

export async function applyFixes(
    results: HealResult[],
    fpFile: FingerprintFile,
    fingerprintsPath: string
): Promise<{ applied: string[]; failed: string[] }> {
    const pagesDir = dirname(fingerprintsPath); // page objects live next to fingerprints.json
    const applied: string[] = [];
    const failed: string[] = [];

    for (const r of results) {
        if (r.status !== "proposed" || !r.newLocator || !r.best) continue;
        const name = `${r.page}.${r.prop}`;
        const file = join(pagesDir, `${r.page}.ts`);

        try {
            const src = await readFile(file, "utf8");
            const line = new RegExp(`(this\\.${r.prop}\\s*=\\s*page\\.)(.+?);[ \\t]*$`, "m");
            if (!line.test(src)) throw new Error(`"this.${r.prop} = page...;" not found in ${file}`);

            await writeFile(file, src.replace(line, (_m, prefix: string) => `${prefix}${r.newLocator};`), "utf8");
            fpFile.pages[r.page].elements[r.prop] = { locator: r.newLocator, fingerprint: fingerprintOf(r.best.el) };
            applied.push(name);
        } catch (err) {
            failed.push(`${name}: ${(err as Error).message}`);
        }
    }

    if (applied.length) await writeFile(fingerprintsPath, JSON.stringify(fpFile, null, 2) + "\n", "utf8");
    return { applied, failed };
}