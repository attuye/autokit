import { describe, expect, it } from "vitest";
import { planArgs } from "../../src/modules/api/clientGen.js";
import type { ApiOperation, ApiParam } from "../../src/modules/api/model.js";

const op = (params: ApiParam[], body?: { required: boolean }): ApiOperation => ({
  id: "op",
  method: "post",
  path: "/pets/{pet-id}",
  tag: "pet",
  params,
  requestBody: body ? { ...body, contentType: "application/json" } : undefined,
  responses: [{ status: "200" }],
  secured: false,
});

const kinds = (o: ApiOperation) => planArgs(o).map((a) => a.kind);

describe("planArgs", () => {
  it("orders path, body, optional query, options", () => {
    const o = op(
      [
        { name: "pet-id", in: "path", required: true },
        { name: "status", in: "query", required: false },
      ],
      { required: true },
    );
    expect(kinds(o)).toEqual(["path", "body", "query", "options"]);
  });

  it("puts a required query before an optional body", () => {
    const o = op([{ name: "q", in: "query", required: true }], { required: false });
    expect(kinds(o)).toEqual(["query", "body", "options"]);
  });

  it("turns path parameter names into identifiers", () => {
    const [first] = planArgs(op([{ name: "pet-id", in: "path", required: true }]));
    expect(first.kind === "path" && first.name).toBe("petId");
  });

  it("always ends with options", () => {
    expect(kinds(op([]))).toEqual(["options"]);
  });
});
