import type { RawElement } from "./domReader.js";

// Everything we know about an element, minus empty values
export type Fingerprint = Partial<RawElement>;

export function fingerprintOf(el: RawElement): Fingerprint {
  const fp: Fingerprint = {};
  for (const [key, value] of Object.entries(el) as [keyof RawElement, string | null][]) {
    if (value !== "" && value !== null && value !== undefined) (fp as Record<string, unknown>)[key] = value;
  }
  return fp;
}

const EMPTY: RawElement = {
  tag: "",
  type: null,
  role: null,
  name: "",
  label: "",
  placeholder: "",
  testId: "",
  dataTest: "",
  id: "",
  nameAttr: "",
  text: "",
  form: "",
  heading: "",
};

// Turns a saved fingerprint back into a full element, for scoring
export function fingerprintToRaw(fp: Fingerprint): RawElement {
  return { ...EMPTY, ...fp };
}
