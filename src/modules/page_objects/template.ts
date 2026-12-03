export type ActionKind = "fill" | "click" | "check" | "select";

export interface PageObjectMember {
  prop: string;
  locatorCode: string;
  unique: boolean;
  action: { kind: ActionKind; name: string } | null;
}

const ACTION_BODY: Record<ActionKind, (prop: string) => [string, string]> = {
  fill: (p) => ["value: string", `await this.${p}.fill(value);`],
  select: (p) => ["value: string", `await this.${p}.selectOption(value);`],
  check: (p) => ["", `await this.${p}.check();`],
  click: (p) => ["", `await this.${p}.click();`],
};

export function renderPageObject(className: string, url: string, members: PageObjectMember[]): string {
  const out: string[] = [];
  out.push(`import type { Locator, Page } from "@playwright/test";`, "");
  out.push(`export class ${className} {`, "  readonly page: Page;");
  for (const m of members) out.push(`  readonly ${m.prop}: Locator;`);

  out.push("", "  constructor(page: Page) {", "    this.page = page;");
  for (const m of members) {
    if (!m.unique) out.push("    // TODO: matches more than one element — refine this locator");
    out.push(`    this.${m.prop} = page.${m.locatorCode};`);
  }
  out.push("  }", "", "  async goto() {", `    await this.page.goto(${JSON.stringify(url)});`, "  }");

  for (const m of members) {
    if (!m.action) continue;
    const [params, body] = ACTION_BODY[m.action.kind](m.prop);
    out.push("", `  async ${m.action.name}(${params}) {`, `    ${body}`, "  }");
  }

  out.push("}");
  return out.join("\n") + "\n";
}