import { withPage } from "../../core/browser.js";
import { readElements, type RawElement } from "../../core/domReader.js";
import { pickLocator } from "../../core/locators.js";
import { refineWithAI } from "./aiRefine.js";
import { actionName, NameRegistry, propertyName } from "./naming.js";
import { renderPageObject, type ActionKind, type Flow, type PageObjectMember } from "./template.js";
import { fingerprintOf } from "../../core/fingerprint.js";
import { plural } from "../../core/text.js";
import type { Browser } from "playwright";

export interface GenerateOptions {
  url: string;
  className?: string;
  headed?: boolean;
  root?: string;
  authFile?: string;
  ai?: boolean;
  timeout?: number;
  failOnRedirect?: boolean;
  previous?: import("./stableNames.js").PreviousElements;
  browser?: Browser;
}

export interface GenerateResult {
  className: string;
  code: string;
  total: number;
  notUnique: number;
  skipped: number;
  aiRenamed: number; // AI renames that are in the final page object
  aiOverridden: number; // AI renames undone because the element kept its previous name
  flows: number;
  warnings: string[];
  members: PageObjectMember[];
  flowList: Flow[];
  stableNames: number;
}

function actionKind(el: RawElement): ActionKind | null {
  if (el.tag === "select") return "select";
  const r = el.role ?? "";
  if (["button", "link", "tab", "menuitem", "combobox"].includes(r)) return "click";
  if (["checkbox", "radio", "switch"].includes(r)) return "check";
  if (el.tag === "input" || el.tag === "textarea" || ["textbox", "searchbox", "spinbutton", "slider"].includes(r))
    return "fill";
  return null;
}

export function classNameFromUrl(url: string): string {
  const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "home";
  const parts = last
    .replace(/\.\w+$/, "")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const base = parts.map((p) => p[0].toUpperCase() + p.slice(1).toLowerCase()).join("") || "Home";
  return /^\d/.test(base) ? `Page${base}` : `${base}Page`;
}

// " · AI: 2 renamed (3 suggestions kept previous names; --fresh-names to accept them), 1 flows"
export function aiSummary(r: Pick<GenerateResult, "aiRenamed" | "aiOverridden" | "flows">): string {
  const kept = r.aiOverridden
    ? ` (${r.aiOverridden} ${plural(r.aiOverridden, "suggestion")} kept previous names; --fresh-names to accept them)`
    : "";
  return ` · AI: ${r.aiRenamed} renamed${kept}, ${r.flows} ${plural(r.flows, "flow")}`;
}

// Counts AI renames by what survived stable names, not by what the AI suggested
export function countAiRenames(
  members: PageObjectMember[],
  beforeAi: Map<PageObjectMember, string>,
  afterAi: Map<PageObjectMember, string>,
): { aiRenamed: number; aiOverridden: number } {
  const changed = members.filter((m) => afterAi.get(m) !== beforeAi.get(m));
  const aiRenamed = changed.filter((m) => m.prop === afterAi.get(m)).length;
  return { aiRenamed, aiOverridden: changed.length - aiRenamed };
}

export async function generatePageObject(opts: GenerateOptions): Promise<GenerateResult> {
  const className = opts.className ?? classNameFromUrl(opts.url);

  // Browser work: collect elements and locators, then close the browser
  const { members, skipped } = await withPage(
    opts.url,
    async (page) => {
      const elements = await readElements(page, opts.root);
      const props = new NameRegistry();
      const methods = new NameRegistry();
      const seen = new Set<string>();
      const members: PageObjectMember[] = [];
      let skipped = 0;

      for (const el of elements) {
        const picked = await pickLocator(page, el);
        if (!picked) {
          skipped++;
          continue;
        }
        if (seen.has(picked.candidate.code)) continue;
        seen.add(picked.candidate.code);

        const prop = props.unique(propertyName(el));
        const kind = actionKind(el);
        members.push({
          prop,
          locatorCode: picked.candidate.code,
          unique: picked.unique,
          role: el.role,
          label: el.name || el.label || el.placeholder || el.text,
          fingerprint: fingerprintOf(el),
          action: kind ? { kind, name: methods.unique(actionName(kind, prop)) } : null,
        });
      }
      return { members, skipped };
    },
    {
      headed: opts.headed,
      authFile: opts.authFile,
      timeout: opts.timeout,
      failOnRedirect: opts.failOnRedirect,
      browser: opts.browser,
    },
  );

  // Optional AI refinement, after the browser is closed
  let flows: Flow[] = [];
  const warnings: string[] = [];
  const beforeAi = new Map(members.map((m) => [m, m.prop]));
  if (opts.ai && members.length) {
    const r = await refineWithAI(members, { className, url: opts.url });
    flows = r.flows;
    warnings.push(...r.warnings);
  }
  const afterAi = new Map(members.map((m) => [m, m.prop]));
  // Keep previous names for elements that are clearly the same
  let stableNames = 0;
  if (opts.previous && members.length) {
    const { applyStableNames } = await import("./stableNames.js");
    stableNames = applyStableNames(members, opts.previous);
  }
  const { aiRenamed, aiOverridden } = countAiRenames(members, beforeAi, afterAi);

  return {
    className,
    code: renderPageObject(className, opts.url, members, flows),
    total: members.length,
    notUnique: members.filter((m) => !m.unique).length,
    skipped,
    aiRenamed,
    aiOverridden,
    flows: flows.length,
    warnings,
    members,
    flowList: flows,
    stableNames,
  };
}
