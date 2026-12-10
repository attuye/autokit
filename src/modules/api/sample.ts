import type { Schema } from "./model.js";

function sampleString(s: Schema, name: string): string {
  switch (s.format) {
    case "email":
      return "autokit@example.com";
    case "date":
      return "2026-01-01";
    case "date-time":
      return "2026-01-01T00:00:00Z";
    case "uuid":
      return "00000000-0000-4000-8000-000000000000";
    case "uri":
    case "url":
      return "https://example.com";
    case "password":
      return "Passw0rd!";
  }
  let v = name ? `sample-${name}` : "sample";
  if (s.minLength && v.length < s.minLength) v = v.padEnd(s.minLength, "x");
  if (s.maxLength && v.length > s.maxLength) v = v.slice(0, s.maxLength);
  return v;
}

export function sampleValue(
  schema: Schema | undefined,
  propName = "",
  depth = 0,
  seen: Set<Schema> = new Set(),
): unknown {
  if (!schema || depth > 5) return null;
  if (seen.has(schema)) return undefined; // self-reference: leave it out instead of nesting forever
  if (schema.$ref) return {}; // unresolved reference
  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0];
  if (schema.default !== undefined) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  if (schema.const !== undefined) return schema.const;

  const inner = new Set(seen).add(schema);
  const variant = schema.oneOf?.[0] ?? schema.anyOf?.[0];
  if (variant) return sampleValue(variant, propName, depth + 1, inner);
  if (Array.isArray(schema.allOf)) {
    return Object.assign(
      {},
      ...schema.allOf.map((s: Schema) => {
        const v = sampleValue(s, propName, depth + 1, inner);
        return v && typeof v === "object" && !Array.isArray(v) ? v : {};
      }),
    );
  }

  const type = Array.isArray(schema.type) ? schema.type.find((t: string) => t !== "null") : schema.type;
  switch (type ?? (schema.properties ? "object" : undefined)) {
    case "string":
      return sampleString(schema, propName);
    case "integer":
      return schema.minimum ?? 1;
    case "number":
      return schema.minimum ?? 1.5;
    case "boolean":
      return true;
    case "array": {
      const item = sampleValue(schema.items, propName, depth + 1, inner);
      return item === undefined ? [] : [item];
    }
    case "object": {
      const obj: Record<string, unknown> = {};
      for (const [key, prop] of Object.entries<Schema>(schema.properties ?? {})) {
        if (prop.readOnly) continue;
        const v = sampleValue(prop, key, depth + 1, inner);
        if (v !== undefined) obj[key] = v;
      }
      return obj;
    }
    default:
      return null;
  }
}
