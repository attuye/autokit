import type { Schema } from "./model.js";

// Maps simple JSON Schemas to TS types; anything complex becomes "unknown"
export function schemaToTs(s?: Schema): string {
  if (!s) return "unknown";
  if (
    Array.isArray(s.enum) &&
    s.enum.length &&
    s.enum.every((v) => ["string", "number", "boolean"].includes(typeof v))
  ) {
    return s.enum.map((v) => JSON.stringify(v)).join(" | ");
  }
  switch (s.type) {
    case "string":
      return "string";
    case "integer":
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    case "array": {
      const inner = schemaToTs(s.items);
      return inner.includes("|") ? `(${inner})[]` : `${inner}[]`;
    }
    default:
      return "unknown";
  }
}
