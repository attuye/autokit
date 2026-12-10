import type { Fingerprint } from "../../core/fingerprint.js";
import { fingerprintToRaw } from "../../core/fingerprint.js";
import { scoreCandidate } from "../../core/match.js";
import { actionName, NameRegistry } from "./naming.js";
import type { PageObjectMember } from "./template.js";

export type PreviousElements = Record<string, { fingerprint: Fingerprint }>;

// Keeps previous property names for elements that are clearly the same. Returns how many renames it prevented.
export function applyStableNames(members: PageObjectMember[], previous: PreviousElements, threshold = 0.8): number {
  // 1. Score every (new element, previous name) pair
  const pairs: { member: PageObjectMember; name: string; confidence: number }[] = [];
  for (const member of members) {
    if (!member.fingerprint) continue;
    const el = fingerprintToRaw(member.fingerprint);
    for (const [name, record] of Object.entries(previous)) {
      const confidence = scoreCandidate(record.fingerprint, el).confidence;
      if (confidence >= threshold) pairs.push({ member, name, confidence });
    }
  }

  // 2. Assign one-to-one, strongest matches first
  pairs.sort((a, b) => b.confidence - a.confidence);
  const assigned = new Map<PageObjectMember, string>();
  const usedNames = new Set<string>();
  for (const p of pairs) {
    if (assigned.has(p.member) || usedNames.has(p.name)) continue;
    assigned.set(p.member, p.name);
    usedNames.add(p.name);
  }

  // 3. Apply kept names first, then make every other name unique around them
  const props = new NameRegistry();
  let kept = 0;
  for (const [member, name] of assigned) {
    if (member.prop !== name) kept++;
    member.prop = name;
    props.unique(name);
  }
  for (const member of members) {
    if (!assigned.has(member)) member.prop = props.unique(member.prop);
  }

  // 4. Method names follow the property names
  const methods = new NameRegistry();
  for (const member of members) {
    if (member.action) member.action.name = methods.unique(actionName(member.action.kind, member.prop));
  }

  return kept;
}
