import { getProvider } from "../../core/aiProvider.js";
import { actionName, NameRegistry, SUFFIX_RE } from "./naming.js";
import type { Flow, PageObjectMember } from "./template.js";

interface AIResponse {
  renames?: Record<string, unknown>;
  flows?: Array<{ name?: unknown; params?: unknown; steps?: Array<{ prop?: unknown; arg?: unknown }> }>;
}

export interface RefineResult {
  renamed: number;
  flows: Flow[];
  warnings: string[];
}

const IDENT = /^[a-z][A-Za-z0-9]{0,40}$/;
const RESERVED = new Set(["page", "goto", "constructor"]);

function buildPrompt(members: PageObjectMember[], ctx: { className: string; url: string }): string {
  const list = members
    .map((m) => `- ${m.prop} | ${m.role ?? "-"} | ${JSON.stringify(m.label)} | ${m.action?.kind ?? "-"}`)
    .join("\n");

  return `You improve a Playwright page object for the page "${ctx.className}" (${ctx.url}).
Elements (current property name | role | visible text or label | action):
${list}

Return JSON only, in this shape:
{"renames": {"currentName": "betterName"}, "flows": [{"name": "login", "params": ["username", "password"], "steps": [{"prop": "usernameInput", "arg": "username"}, {"prop": "passwordInput", "arg": "password"}, {"prop": "loginButton"}]}]}

Rules:
- Renames: camelCase English names that keep the same ending (Button, Link, Input, Checkbox, Radio, Select, ...). Only rename when clearly better. Translate non-English labels to English.
- Flows: only for obvious multi-step user tasks (login, search, submitting a form). Steps use the current property names. "arg" is required for fill/select steps and must be one of the params; omit it for click/check steps.
- If nothing should change, return {"renames": {}, "flows": []}.`;
}

function resolveFlows(
  raw: AIResponse["flows"],
  byProp: Map<string, PageObjectMember>,
  warnings: string[]
): Flow[] {
  const flows: Flow[] = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    if (typeof f?.name !== "string" || !IDENT.test(f.name)) continue;
    const params = Array.isArray(f.params)
      ? f.params.filter((p): p is string => typeof p === "string" && IDENT.test(p))
      : [];
    if (new Set(params).size !== params.length || !Array.isArray(f.steps) || f.steps.length < 2) continue;

    const steps: Flow["steps"] = [];
    let ok = true;
    for (const s of f.steps) {
      const m = byProp.get(String(s?.prop));
      if (!m?.action) { ok = false; break; }
      const needsArg = m.action.kind === "fill" || m.action.kind === "select";
      const hasArg = typeof s.arg === "string" && params.includes(s.arg);
      if (needsArg !== hasArg) { ok = false; break; }
      steps.push({ member: m, arg: needsArg ? (s.arg as string) : undefined });
    }
    if (ok) flows.push({ name: f.name, params, steps });
    else warnings.push(`Flow "${f.name}" dropped: invalid steps`);
  }
  return flows;
}

function applyRenames(
  raw: AIResponse["renames"],
  byProp: Map<string, PageObjectMember>,
  warnings: string[]
): number {
  const taken = new Set(byProp.keys());
  let renamed = 0;
  for (const [oldName, newName] of Object.entries(raw ?? {})) {
    const m = byProp.get(oldName);
    if (!m || typeof newName !== "string" || newName === oldName) continue;
    const suffix = oldName.match(SUFFIX_RE)?.[1];
    if (!IDENT.test(newName) || RESERVED.has(newName) || (suffix && !newName.endsWith(suffix))) {
      warnings.push(`Rename ${oldName} → ${String(newName)} rejected`);
      continue;
    }
    if (taken.has(newName)) continue;
    taken.delete(oldName);
    taken.add(newName);
    m.prop = newName;
    renamed++;
  }
  return renamed;
}

export async function refineWithAI(
  members: PageObjectMember[],
  ctx: { className: string; url: string }
): Promise<RefineResult> {
  let data: AIResponse;
  try {
    const raw = await getProvider().generate(buildPrompt(members, ctx), { json: true });
    data = JSON.parse(raw) as AIResponse;
  } catch (err) {
    return { renamed: 0, flows: [], warnings: [`AI step skipped: ${(err as Error).message}`] };
  }

  const warnings: string[] = [];
  const byProp = new Map(members.map((m) => [m.prop, m]));

  // 1. Flows first: they reference the original names
  const flows = resolveFlows(data.flows, byProp, warnings);
  // 2. Renames
  const renamed = applyRenames(data.renames, byProp, warnings);
  // 3. Method names follow the new property names
  const methods = new NameRegistry();
  for (const m of members) if (m.action) m.action.name = methods.unique(actionName(m.action.kind, m.prop));
  // 4. Drop flows whose names clash with anything
  const taken = new Set<string>([
    ...RESERVED,
    ...members.map((m) => m.prop),
    ...members.flatMap((m) => (m.action ? [m.action.name] : [])),
  ]);
  const finalFlows = flows.filter((f) => {
    if (taken.has(f.name)) { warnings.push(`Flow "${f.name}" dropped: name clash`); return false; }
    taken.add(f.name);
    return true;
  });

  return { renamed, flows: finalFlows, warnings };
}