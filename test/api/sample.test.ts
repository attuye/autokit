import { describe, expect, it } from "vitest";
import { sampleValue } from "../../src/modules/api/sample.js";

describe("sampleValue", () => {
    it("prefers the spec's example", () => {
        expect(sampleValue({ type: "string", example: "doggie" })).toBe("doggie");
    });

    it("uses the first enum value", () => {
        expect(sampleValue({ type: "string", enum: ["available", "sold"] })).toBe("available");
    });

    it("uses realistic values for known formats", () => {
        expect(sampleValue({ type: "string", format: "email" })).toBe("autokit@example.com");
        expect(sampleValue({ type: "string", format: "uuid" })).toMatch(/^[0-9a-f-]{36}$/);
    });

    it("respects minLength", () => {
        expect((sampleValue({ type: "string", minLength: 12 }, "x") as string).length).toBe(12);
    });

    it("leaves readOnly fields out of request bodies", () => {
        const body = sampleValue({
            type: "object",
            properties: { id: { type: "integer", readOnly: true }, name: { type: "string" } },
        });
        expect(body).toEqual({ name: "sample-name" });
    });

    it("merges allOf parts", () => {
        const v = sampleValue({
            allOf: [
                { type: "object", properties: { a: { type: "string" } } },
                { type: "object", properties: { b: { type: "integer" } } },
            ],
        });
        expect(v).toEqual({ a: "sample-a", b: 1 });
    });

    it("does not loop on circular references", () => {
        expect(sampleValue({ $ref: "#/components/schemas/Category" })).toEqual({});
    });

    it("handles real object cycles from resolved $refs", () => {
        const item: Record<string, any> = {
            type: "object",
            required: ["name"],
            properties: { name: { type: "string", example: "Widget" } },
        };
        item.properties.parent = item; // what the parser produces for parent: $ref Item
        expect(sampleValue(item)).toEqual({ name: "Widget" });
    });
});