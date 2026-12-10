import type { RawElement } from "../../core/domReader.js";

const SUFFIX: Record<string, string> = {
  button: "Button",
  link: "Link",
  textbox: "Input",
  searchbox: "Input",
  spinbutton: "Input",
  checkbox: "Checkbox",
  radio: "Radio",
  combobox: "Select",
  listbox: "Select",
  switch: "Toggle",
  tab: "Tab",
  menuitem: "MenuItem",
  slider: "Slider",
};
export const SUFFIX_RE = /(Button|Link|Input|Checkbox|Radio|Select|Toggle|Tab|MenuItem|Slider)\d*$/;

const STOP_WORDS = new Set(["a", "an", "the"]);

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => w && !STOP_WORDS.has(w.toLowerCase()))
    .slice(0, 5);

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const toCamel = (parts: string[]) => parts.map((p, i) => (i === 0 ? p.toLowerCase() : cap(p.toLowerCase()))).join("");

export function propertyName(el: RawElement): string {
  const suffix = SUFFIX[el.role ?? ""] ?? (el.tag === "select" ? "Select" : el.tag === "a" ? "Link" : "Input");
  const source = el.name || el.label || el.placeholder || el.testId || el.dataTest || el.nameAttr || el.id || el.text;
  let w = words(source);
  if (w.length && w[w.length - 1].toLowerCase() === suffix.toLowerCase()) w = w.slice(0, -1);
  let name = toCamel([...w, suffix]);
  if (/^\d/.test(name)) name = "el" + cap(name);
  return name;
}

export function actionName(verb: string, prop: string): string {
  const stem = prop.replace(SUFFIX_RE, "");
  return verb + cap(stem || prop);
}

export class NameRegistry {
  private used = new Map<string, number>();
  unique(base: string): string {
    const n = this.used.get(base) ?? 0;
    this.used.set(base, n + 1);
    return n === 0 ? base : `${base}${n + 1}`;
  }
}
