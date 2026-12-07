import SwaggerParser from "@apidevtools/swagger-parser";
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
    let url: string = server.url.replace(/\{(\w+)\}/g, (_: string, name: string) => server.variables?.[name]?.default ?? name);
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

export async function loadSpec(source: string): Promise<ApiSpec> {
    let api: Obj;
    try {
        // Resolve every $ref; self-referencing schemas become real object cycles that our generators handle safely
        api = (await SwaggerParser.dereference(source, { dereference: { circular: true } })) as Obj;
    } catch (err) {
        const msg = (err as Error).message;
        if (msg.includes(source) || /ENOENT|ECONNREFUSED|ENOTFOUND/.test(msg)) {
            throw new Error(
                `Could not load the spec from ${source}. Check the URL or file path, and that the server is running.` +
                (source.includes("localhost") ? " Tip: try 127.0.0.1 instead of localhost." : "")
            );
        }
        throw err; // a real problem inside the spec, e.g. a broken $ref
    }

    if (typeof api.openapi !== "string" || !api.openapi.startsWith("3.")) {
        const found = api.swagger ? `Swagger ${api.swagger}` : "an unknown format";
        throw new Error(
            `Only OpenAPI 3.x is supported (found ${found}). Convert it first: npx swagger2openapi spec.json -o openapi.json`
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
        baseUrl: resolveBaseUrl(api.servers?.[0], source),
        operations,
    };
}