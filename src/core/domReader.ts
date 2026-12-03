import type { Page } from "playwright";

export interface RawElement {
  tag: string;
  type: string | null;
  role: string | null;
  name: string; // approximate accessible name
  label: string;
  placeholder: string;
  testId: string;
  dataTest: string;
  id: string;
  nameAttr: string;
  text: string;
}

// Plain JS string on purpose: tsx/esbuild injects helpers into
// functions passed to page.evaluate, which break inside the browser.
const COLLECT_SCRIPT = `(root) => {
  const SELECTOR = [
    "a[href]", "button", "input:not([type=hidden])", "select", "textarea",
    "[role=button]", "[role=link]", "[role=checkbox]", "[role=radio]",
    "[role=tab]", "[role=menuitem]", "[role=combobox]", "[role=textbox]", "[role=switch]"
  ].join(",");

  const scope = root ? document.querySelector(root) : document;
  if (!scope) throw new Error("Root not found: " + root);

  const clean = (t) => (t || "").replace(/\\s+/g, " ").trim().slice(0, 80);

  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    const s = window.getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
  };

  const implicitRole = (el) => {
    const tag = el.tagName.toLowerCase();
    if (tag === "a") return "link";
    if (tag === "button") return "button";
    if (tag === "textarea") return "textbox";
    if (tag === "select") return el.multiple || el.size > 1 ? "listbox" : "combobox";
    if (tag === "input") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (["button", "submit", "reset", "image"].includes(t)) return "button";
      if (t === "checkbox") return "checkbox";
      if (t === "radio") return "radio";
      if (t === "range") return "slider";
      if (t === "number") return "spinbutton";
      if (t === "search") return "searchbox";
      if (["text", "email", "tel", "url"].includes(t)) return "textbox";
      return null; // password and others have no ARIA role
    }
    return null;
  };

  const textOfIds = (ids) => ids.split(/\\s+/)
    .map((id) => { const n = document.getElementById(id); return n ? n.textContent : ""; })
    .join(" ");

  const clickable = ["button", "link", "tab", "menuitem", "checkbox", "radio", "switch"];
  const results = [];

  scope.querySelectorAll(SELECTOR).forEach((el) => {
    if (!isVisible(el)) return;
    const tag = el.tagName.toLowerCase();
    const type = tag === "input" ? (el.getAttribute("type") || "text").toLowerCase() : null;
    const role = el.getAttribute("role") || implicitRole(el);
    const ariaLabel = clean(el.getAttribute("aria-label"));
    const labelledBy = el.getAttribute("aria-labelledby");
    const label = el.labels && el.labels.length ? clean(el.labels[0].textContent) : "";
    const placeholder = clean(el.getAttribute("placeholder"));
    const text = clean(tag === "input"
      ? (["button", "submit", "reset"].includes(type) ? el.value : "")
      : el.textContent);
    const img = el.querySelector("img[alt]");

    const name = ariaLabel
      || (labelledBy ? clean(textOfIds(labelledBy)) : "")
      || label
      || (clickable.includes(role) ? (text || (img ? clean(img.getAttribute("alt")) : "")) : "")
      || clean(el.getAttribute("title"))
      || placeholder;

    results.push({
      tag, type, role, name, label, placeholder, text,
      testId: el.getAttribute("data-testid") || "",
      dataTest: el.getAttribute("data-test") || el.getAttribute("data-cy") || "",
      id: el.id || "",
      nameAttr: el.getAttribute("name") || "",
    });
  });

  return results;
}`;

export async function readElements(page: Page, root?: string): Promise<RawElement[]> {
  const call = `(${COLLECT_SCRIPT})(${JSON.stringify(root ?? null)})`;
  return (await page.evaluate(call)) as RawElement[];
}