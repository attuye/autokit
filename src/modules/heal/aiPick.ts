import { getProvider } from "../../core/aiProvider.js";
import type { Fingerprint } from "../../core/fingerprint.js";
import type { HealResult } from "./heal.js";

const compact = (o: object) =>
  JSON.stringify(Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v !== null && v !== undefined)));

function buildPrompt(fp: Fingerprint, r: HealResult): string {
  const candidates = r.alternatives!.map((a, i) => `${i}: ${compact(a.score.el)}`).join("\n");
  return `A UI test locator broke after the web page changed. Decide which current element is the same element as before.

Before (saved description of the element):
${compact(fp)}

Current candidates on the page:
${candidates}

Judge by meaning and purpose, not spelling: "Sign in" and "Log in" are the same action; "Delete" and "Save" are not.
Return JSON only: {"choice": <candidate number, or -1 if none is the same element>, "reason": "<one short sentence>"}`;
}

// AI breaks ties between real candidates; it never invents a locator
export async function aiTieBreak(
  results: HealResult[],
  fingerprintOf: (r: HealResult) => Fingerprint | undefined,
): Promise<void> {
  for (const r of results) {
    if ((r.status !== "review" && r.status !== "no-match") || !r.alternatives?.length) continue;
    const fp = fingerprintOf(r);
    if (!fp) continue;

    try {
      const raw = await getProvider().generate(buildPrompt(fp, r), { json: true });
      const data = JSON.parse(raw) as { choice?: unknown; reason?: unknown };
      const reason = typeof data.reason === "string" ? data.reason.slice(0, 200) : "";

      if (data.choice === -1) {
        r.status = "no-match";
        r.aiReason = reason || "none of the candidates is the same element";
        continue;
      }

      const i = data.choice;
      if (typeof i === "number" && Number.isInteger(i) && i >= 0 && i < r.alternatives.length) {
        const alt = r.alternatives[i];
        // A tie (review) can become a proposal; a weak match (no-match) only becomes a review
        r.status = r.status === "review" ? "proposed" : "review";
        r.newLocator = alt.locator;
        r.best = alt.score;
        r.aiReason = reason || "chosen by AI";
        r.message = undefined;
      } else {
        r.message = "the AI gave an invalid answer; left for review";
      }
    } catch (err) {
      r.message = `AI step skipped: ${(err as Error).message}`;
    }
  }
}
