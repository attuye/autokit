import SwaggerParser from "@apidevtools/swagger-parser";
import { readFile } from "node:fs/promises";
import { parse as parseYaml } from "yaml";
import { HTTP_METHODS, type ApiOperation, type ApiParam, type ApiResponse, type ApiSpec } from "./model.js";

type Obj = Record<string, any>;

export function toIdentifier(s: string): string {
  const parts = s.split(/[^A-Za-z0-9]+/).filter(Boolean);
  const id = parts
    .map((p, i) => (i === 0 ? p[0].toLowerCase() + p.slice(1) : p[0].toUpperCase() + p.slice(1)))
    .join("");
  if (!id) return "op";
  return /^[A-Za-z_]/.test(id) ? id : "op" + id;
}

function resolveBaseUrl(server: Obj | undefined, source: string): string {
  if (!server?.url) return "";
  // Fill server variables like https://{env}.api.com with their defaults
  let url: string = server.url.replace(
    /\{(\w+)\}/g,
    (_: string, name: string) => server.variables?.[name]?.default ?? name,
  );
  if (!/^https?:\/\//.test(url) && /^https?:\/\//.test(source)) url = new URL(url, source).toString();
  return url.replace(/\/$/, "");
}

const isSecured = (security: unknown): boolean =>
  Array.isArray(security) && security.some((req) => req && Object.keys(req).length > 0);

function mergeParams(pathLevel: Obj[], opLevel: Obj[]): ApiParam[] {
  const merged = new Map<string, ApiParam>();
  for (const p of [...pathLevel, ...opLevel]) {
    if (!p?.name || !p?.in) continue;
    merged.set(`${p.in}:${p.name}`, {
      name: p.name,
      in: p.in,
      required: !!p.required || p.in === "path",
      schema: p.schema,
    });
  }
  return [...merged.values()];
}

function readBody(rb: Obj | undefined): ApiOperation["requestBody"] {
  if (!rb?.content) return undefined;
  const types = Object.keys(rb.content);
  const contentType = types.find((t) => t.includes("json")) ?? types[0];
  return { required: !!rb.required, contentType, schema: rb.content[contentType]?.schema };
}

function readResponses(responses: Obj): ApiResponse[] {
  return Object.entries<Obj>(responses).map(([status, r]) => {
    const content = r?.content ?? {};
    const json = Object.keys(content).find((t) => t.includes("json"));
    return { status, description: r?.description, schema: json ? content[json].schema : undefined };
  });
}

const isUrl = (s: string) => /^https?:\/\//i.test(s);

// Downloads or reads the spec ourselves, so every failure names its real cause
async function readSource(source: string): Promise<string> {
  if (!isUrl(source)) {
    try {
      return await readFile(source, "utf8");
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      throw new Error(`Could not read the spec file ${source}: ${code ?? (err as Error).message}`);
    }
  }
  let res: Response;
  try {
    res = await fetch(source, { signal: AbortSignal.timeout(30_000) });
  } catch (err) {
    const cause = (err as { cause?: { code?: string; message?: string } }).cause;
    const reason = cause?.code ?? cause?.message ?? (err as Error).message;
    throw new Error(`Could not download the spec from ${source}: ${reason}. Is the server running?`);
  }
  if (!res.ok)
    throw new Error(`Could not download the spec from ${source}: HTTP ${res.status} ${res.statusText}`.trim());
  return res.text();
}

function parseSpec(text: string, source: string): Obj {
  try {
    return JSON.parse(text) as Obj;
  } catch {
    // not JSON: try YAML
  }
  try {
    const doc = parseYaml(text);
    if (doc && typeof doc === "object") return doc as Obj;
  } catch (err) {
    throw new Error(`The spec at ${source} is not valid JSON or YAML: ${(err as Error).message.split("\n")[0]}`);
  }
  throw new Error(`The spec at ${source} is not valid JSON or YAML.`);
}

export async function loadSpec(source: string): Promise<ApiSpec> {
  const doc = parseSpec(await readSource(source), source);
  // Before dereference: swagger-parser rewrites relative servers in place and drops the port
  const baseUrl = resolveBaseUrl(doc.servers?.[0], source);

  let api: Obj;
  try {
    // Resolve every $ref. Passing the source too lets refs to other files resolve relative to it.
    // Self-referencing schemas become real object cycles that our generators handle safely.
    api = (await SwaggerParser.dereference(source, doc as any, { dereference: { circular: true } })) as Obj;
  } catch (err) {
    throw new Error(`The spec at ${source} has a problem: ${(err as Error).message.split("\n")[0]}`);
  }

  if (typeof api.openapi !== "string" || !api.openapi.startsWith("3.")) {
    const found = api.swagger ? `Swagger ${api.swagger}` : "an unknown format";
    throw new Error(
      `Only OpenAPI 3.x is supported (found ${found}). Convert it first: npx swagger2openapi spec.json -o openapi.json`,
    );
  }

  const globalSecured = isSecured(api.security);
  const usedIds = new Map<string, number>();
  const uniqueId = (base: string) => {
    const n = usedIds.get(base) ?? 0;
    usedIds.set(base, n + 1);
    return n === 0 ? base : `${base}${n + 1}`;
  };

  const operations: ApiOperation[] = [];
  for (const [path, item] of Object.entries<Obj>(api.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const op: Obj | undefined = item[method];
      if (!op) continue;
      operations.push({
        id: uniqueId(toIdentifier(op.operationId ?? `${method} ${path}`)),
        method,
        path,
        tag: op.tags?.[0] ?? "default",
        summary: op.summary,
        params: mergeParams(item.parameters ?? [], op.parameters ?? []),
        requestBody: readBody(op.requestBody),
        responses: readResponses(op.responses ?? {}),
        secured: op.security !== undefined ? isSecured(op.security) : globalSecured,
      });
    }
  }

  return {
    title: api.info?.title ?? "API",
    version: api.info?.version ?? "",
    baseUrl,
    operations,
  };
}
