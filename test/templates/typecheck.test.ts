import { describe, expect, it } from "vitest";
import { typecheckProject } from "../e2e/typecheck.js";

// Type-checks the template packages the way a platform repo will: as source, strict, with @scope/*
// resolving to the sibling packages. templates/tsconfig.json is also what editors use for these files.
describe("platform templates", () => {
  it("type-check", () => {
    expect(typecheckProject("templates/tsconfig.json")).toEqual([]);
  }, 60_000);
});
