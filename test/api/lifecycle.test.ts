import { describe, expect, it } from "vitest";
import { detectLifecycles, idFieldFor } from "../../src/modules/api/lifecycle.js";
import { loadSpec } from "../../src/modules/api/loader.js";
import type { ApiOperation } from "../../src/modules/api/model.js";
import { generateLifecycleTests } from "../../src/modules/api/lifecycleGen.js";

const createWith = (props: string[]): ApiOperation => ({
    id: "create", method: "post", path: "/x", tag: "x", params: [], secured: false,
    requestBody: { required: true, contentType: "application/json", schema: { type: "object", properties: Object.fromEntries(props.map((p) => [p, { type: "string" }])) } },
    responses: [{ status: "200" }],
});

describe("idFieldFor", () => {
    it("uses the parameter name when the body has it", () => {
        expect(idFieldFor("username", "user", createWith(["username", "email"]))).toBe("username");
    });

    it("strips the resource prefix: petId → id", () => {
        expect(idFieldFor("petId", "pet", createWith(["id", "name"]))).toBe("id");
    });

    it("gives up when no field fits", () => {
        expect(idFieldFor("slug", "post", createWith(["title"]))).toBeUndefined();
    });
});

describe("detectLifecycles", () => {
    it("finds create → read → delete on the mini spec", async () => {
        const [lc, ...rest] = detectLifecycles(await loadSpec("test/fixtures/mini-api.yaml"));
        expect(rest).toEqual([]);
        expect(lc.resource).toBe("items");
        expect(lc.idField).toBe("id");
        expect(lc.create.id).toBe("createItem");
        expect(lc.read?.id).toBe("getItem");
        expect(lc.remove?.id).toBe("deleteItemsItemId");
        expect(lc.update).toBeUndefined();
    });
});

describe("generateLifecycleTests", () => {
    it("makes a separate numeric id unique when chaining on another field", () => {
        const user = { type: "object", properties: { id: { type: "integer", example: 10 }, username: { type: "string", example: "theUser" } } };
        const op = (o: Partial<ApiOperation>): ApiOperation => ({
            id: "x", method: "get", path: "/user", tag: "user", params: [], responses: [{ status: "200", schema: user }], secured: false, ...o,
        });
        const usernameParam = { name: "username", in: "path" as const, required: true, schema: { type: "string" } };
        const [file] = generateLifecycleTests({
            title: "t", version: "1", baseUrl: "",
            operations: [
                op({ id: "createUser", method: "post", requestBody: { required: true, contentType: "application/json", schema: user } }),
                op({ id: "getUserByName", path: "/user/{username}", params: [usernameParam] }),
            ],
        });
        expect(file.content).toContain('"username": uniqueId, "id": uniqueNumber');
        expect(file.content).toContain("const uniqueNumber = Date.now() % 1_000_000_000;");
    });
});