import type { ApiOperation, ApiSpec, Schema } from "./model.js";
import { firstSuccess } from "./schemaGen.js";

export interface Lifecycle {
    tag: string;
    resource: string;     // last segment of the collection path, e.g. "pet"
    idParam: string;      // path parameter on item operations, e.g. "petId"
    idField: string;      // field holding the ID in create bodies/responses, e.g. "id"
    create: ApiOperation;
    read?: ApiOperation;
    update?: ApiOperation;
    remove?: ApiOperation;
}

const ITEM_PATH = /^(.*)\/\{([^}]+)\}$/; // a collection path plus exactly one {param}

const propsOf = (s?: Schema): string[] => (s?.properties ? Object.keys(s.properties) : []);

// Which field holds the ID? Tries the param name, the param minus the resource prefix, then "id"
export function idFieldFor(param: string, resource: string, create: ApiOperation): string | undefined {
    const fields = new Set([...propsOf(firstSuccess(create)?.schema), ...propsOf(create.requestBody?.schema)]);
    const rest = param.toLowerCase().startsWith(resource.toLowerCase()) ? param.slice(resource.length) : "";
    const candidates = [param, rest && rest[0].toLowerCase() + rest.slice(1), "id"].filter(Boolean);
    return candidates.find((c) => fields.has(c));
}

export function detectLifecycles(spec: ApiSpec): Lifecycle[] {
    const lifecycles: Lifecycle[] = [];

    for (const create of spec.operations) {
        if (create.method !== "post" || ITEM_PATH.test(create.path) || !create.requestBody) continue;

        const itemOps = spec.operations.filter((o) => o.path.match(ITEM_PATH)?.[1] === create.path);
        if (!itemOps.length) continue;

        const idParam = itemOps[0].path.match(ITEM_PATH)![2];
        const resource = create.path.split("/").filter(Boolean).pop() ?? "";
        const idField = idFieldFor(idParam, resource, create);
        if (!idField) continue; // can't chain without knowing where the ID is

        const read = itemOps.find((o) => o.method === "get");
        const remove = itemOps.find((o) => o.method === "delete");
        if (!read && !remove) continue; // nothing to chain

        const update =
            itemOps.find((o) => o.method === "put" || o.method === "patch") ??
            spec.operations.find((o) => o.path === create.path && (o.method === "put" || o.method === "patch") && !!o.requestBody);

        lifecycles.push({ tag: create.tag, resource, idParam, idField, create, read, update, remove });
    }
    return lifecycles;
}