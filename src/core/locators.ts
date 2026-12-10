import type { Locator, Page } from "playwright";
import type { RawElement } from "./domReader.js";

type AriaRole = Parameters<Page["getByRole"]>[0];

export interface LocatorCandidate {
  strategy: "testId" | "role" | "label" | "placeholder" | "dataTest" | "id" | "nameAttr";
  code: string; // e.g. getByRole("button", { name: "Login", exact: true })
  locate: (page: Page) => Locator;
}

export interface PickedLocator {
  candidate: LocatorCandidate;
  unique: boolean;
}

const q = (s: string) => JSON.stringify(s);
const SAFE_ID = /^[A-Za-z][\w-]*$/;

export function buildCandidates(el: RawElement): LocatorCandidate[] {
  const c: LocatorCandidate[] = [];

  if (el.testId)
    c.push({ strategy: "testId", code: `getByTestId(${q(el.testId)})`, locate: (p) => p.getByTestId(el.testId) });

  if (el.role && el.name)
    c.push({
      strategy: "role",
      code: `getByRole(${q(el.role)}, { name: ${q(el.name)}, exact: true })`,
      locate: (p) => p.getByRole(el.role as AriaRole, { name: el.name, exact: true }),
    });

  if (el.role && el.name)
    c.push({
      strategy: "role",
      code: `getByRole(${q(el.role)}, { name: ${q(el.name)} })`,
      locate: (p) => p.getByRole(el.role as AriaRole, { name: el.name }),
    });

  if (el.label)
    c.push({
      strategy: "label",
      code: `getByLabel(${q(el.label)}, { exact: true })`,
      locate: (p) => p.getByLabel(el.label, { exact: true }),
    });

  if (el.placeholder)
    c.push({
      strategy: "placeholder",
      code: `getByPlaceholder(${q(el.placeholder)}, { exact: true })`,
      locate: (p) => p.getByPlaceholder(el.placeholder, { exact: true }),
    });

  if (el.dataTest) {
    const sel = `[data-test=${q(el.dataTest)}]`;
    c.push({ strategy: "dataTest", code: `locator(${q(sel)})`, locate: (p) => p.locator(sel) });
  }

  if (el.id && SAFE_ID.test(el.id)) {
    const sel = `#${el.id}`;
    c.push({ strategy: "id", code: `locator(${q(sel)})`, locate: (p) => p.locator(sel) });
  }

  if (el.nameAttr) {
    const sel = `${el.tag}[name=${q(el.nameAttr)}]`;
    c.push({ strategy: "nameAttr", code: `locator(${q(sel)})`, locate: (p) => p.locator(sel) });
  }

  if (el.role)
    c.push({
      strategy: "role",
      code: `getByRole(${q(el.role)})`,
      locate: (p) => p.getByRole(el.role as AriaRole),
    });

  if (el.type) {
    const sel = `${el.tag}[type=${q(el.type)}]`;
    c.push({ strategy: "nameAttr", code: `locator(${q(sel)})`, locate: (p) => p.locator(sel) });
  }

  return c;
}

export async function pickLocator(page: Page, el: RawElement): Promise<PickedLocator | null> {
  let fallback: LocatorCandidate | null = null;
  for (const cand of buildCandidates(el)) {
    const count = await cand
      .locate(page)
      .count()
      .catch(() => 0);
    if (count === 1) return { candidate: cand, unique: true };
    if (count > 1 && !fallback) fallback = cand;
  }
  return fallback ? { candidate: fallback, unique: false } : null;
}
