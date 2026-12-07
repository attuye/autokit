import type { Page } from "playwright";
import { withPage } from "../../core/browser.js";
import { readElements, type RawElement } from "../../core/domReader.js";
import { type Fingerprint, fingerprintToRaw } from "../../core/fingerprint.js";
import { buildCandidates, pickLocator } from "../../core/locators.js";
import type { FingerprintFile } from "../ui/fingerprints.js";
import { normalizeLocator, type BrokenLocator } from "./broken.js";
import { rankCandidates, type Score } from "./match.js";

export type HealStatus = "proposed" | "review" | "no-match" | "still-works" | "error";

export interface Alternative {
    score: Score;
    locator: string; // unique locator for this candidate
}

export interface HealResult {
    page: string;
    prop: string;
    oldLocator: string;
    status: HealStatus;
    newLocator?: string;
    best?: Score;
    runnerUp?: Score;
    alternatives?: Alternative[]; // only collected with --ai
    aiReason?: string;
    message?: string;
}

export interface HealOptions {
    authFile?: string;
    minConfidence: number;
    reviewConfidence: number;
    headed?: boolean;
    ai?: boolean;
}

// const EMPTY: RawElement = {
//     tag: "", type: null, role: null, name: "", label: "", placeholder: "",
//     testId: "", dataTest: "", id: "", nameAttr: "", text: "", form: "", heading: "",
// };
// const toRaw = (fp: Fingerprint): RawElement => ({ ...EMPTY, ...fp });

// Rebuilds the old locator from the fingerprint and checks it against the live page
async function stillWorks(page: Page, fp: Fingerprint, oldLocator: string): Promise<boolean> {
    const target = normalizeLocator(oldLocator);
    const candidate = buildCandidates(fingerprintToRaw(fp)).find((c) => normalizeLocator(c.code) === target);
    if (!candidate) return false;
    return (await candidate.locate(page).count().catch(() => 0)) === 1;
}

// Top candidates that have a unique locator: what the AI may choose from
async function alternativesFor(page: Page, ranked: Score[]): Promise<Alternative[]> {
    const out: Alternative[] = [];
    for (const s of ranked.slice(0, 3)) {
        if (s.confidence < 0.2) break;
        const picked = await pickLocator(page, s.el);
        if (picked?.unique) out.push({ score: s, locator: picked.candidate.code });
    }
    return out;
}

export async function healAll(broken: BrokenLocator[], fpFile: FingerprintFile, opts: HealOptions): Promise<HealResult[]> {
    // Group targets per page, so each page opens once
    const byPage = new Map<string, { prop: string; oldLocator: string }[]>();
    for (const b of broken) {
        for (const o of b.owners) {
            const list = byPage.get(o.page) ?? [];
            if (!list.some((t) => t.prop === o.prop)) list.push({ prop: o.prop, oldLocator: b.locator });
            byPage.set(o.page, list);
        }
    }

    const results: HealResult[] = [];
    for (const [pageName, targets] of byPage) {
        const record = fpFile.pages[pageName];
        if (!record) {
            for (const t of targets) results.push({ page: pageName, ...t, status: "error", message: "page not in fingerprints.json" });
            continue;
        }

        const done = new Set<string>();
        try {
            await withPage(record.url, async (page) => {
                const elements = await readElements(page, record.root);

                for (const t of targets) {
                    const base = { page: pageName, prop: t.prop, oldLocator: t.oldLocator };
                    done.add(t.prop);
                    const fp = record.elements[t.prop]?.fingerprint;

                    if (!fp) {
                        results.push({ ...base, status: "error", message: "no fingerprint for this property" });
                        continue;
                    }
                    if (await stillWorks(page, fp, t.oldLocator)) {
                        results.push({ ...base, status: "still-works", message: "the old locator finds exactly one element now: likely timing or app state, not a UI change" });
                        continue;
                    }

                    const ranked = rankCandidates(fp, elements);
                    const [best, runnerUp] = ranked;
                    const alternatives = opts.ai ? await alternativesFor(page, ranked) : undefined;

                    if (!best || best.confidence < opts.reviewConfidence) {
                        results.push({ ...base, status: "no-match", best, alternatives });
                        continue;
                    }

                    const picked = await pickLocator(page, best.el);
                    if (!picked) {
                        results.push({ ...base, status: "no-match", best, alternatives, message: "the best match has no usable locator" });
                        continue;
                    }

                    const tooClose = !!runnerUp && best.confidence - runnerUp.confidence < 0.05;
                    const status: HealStatus = best.confidence >= opts.minConfidence && !tooClose ? "proposed" : "review";
                    results.push({
                        ...base,
                        status,
                        newLocator: picked.candidate.code,
                        best,
                        runnerUp,
                        alternatives: status === "review" ? alternatives : undefined,
                        message: tooClose ? `the runner-up is almost as likely (${Math.round(runnerUp!.confidence * 100)}%)` : undefined,
                    });
                }
            }, { authFile: record.auth ? opts.authFile : undefined, headed: opts.headed, failOnRedirect: true });
        } catch (err) {
            const message = (err as Error).message.split("\n")[0];
            for (const t of targets) if (!done.has(t.prop)) results.push({ page: pageName, ...t, status: "error", message });
        }
    }
    if (opts.ai) {
        const { aiTieBreak } = await import("./aiPick.js");
        await aiTieBreak(results, (r) => fpFile.pages[r.page]?.elements[r.prop]?.fingerprint);
    }
    return results;
}