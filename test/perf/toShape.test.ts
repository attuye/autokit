import { describe, expect, it } from "vitest";
import { toShape } from "../../src/modules/perf/k6ChecksGen.js";

describe("toShape", () => {
  it("keeps required keys and nested types", () => {
    expect(
      toShape({
        type: "object",
        required: ["name"],
        properties: { name: { type: "string" }, tags: { type: "array", items: { type: "string" } } },
      }),
    ).toEqual({
      t: "object",
      req: ["name"],
      props: { name: { t: "string" }, tags: { t: "array", items: { t: "string" } } },
    });
  });

  it("understands both ways of writing nullable", () => {
    expect(toShape({ type: ["string", "null"] })).toEqual({ t: "string", n: true });
    expect(toShape({ type: "string", nullable: true })).toEqual({ t: "string", n: true });
  });

  it("keeps enums", () => {
    expect(toShape({ type: "string", enum: ["a", "b"] })).toEqual({ t: "string", enum: ["a", "b"] });
  });

  it("merges allOf", () => {
    expect(
      toShape({
        allOf: [
          { type: "object", required: ["id"], properties: { id: { type: "integer" } } },
          { type: "object", properties: { name: { type: "string" } } },
        ],
      }),
    ).toEqual({ t: "object", req: ["id"], props: { id: { t: "integer" }, name: { t: "string" } } });
  });

  it("accepts anything for alternatives and circular refs", () => {
    expect(toShape({ oneOf: [{ type: "string" }, { type: "integer" }] })).toEqual({});
    expect(toShape({ $ref: "#/x" })).toEqual({});
  });

  it("stops after 3 levels of nesting", () => {
    const nest = (depth: number): Record<string, unknown> =>
      depth === 0 ? { type: "string" } : { type: "object", properties: { child: nest(depth - 1) } };
    const shape = toShape(nest(5)) as any;
    expect(shape.props.child.props.child.props.child.props.child).toEqual({});
  });
});
