import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { templatesDir } from "../../src/core/templates.js";

describe("templatesDir", () => {
  it("finds the repository's templates when running from source", () => {
    const dir = templatesDir();
    expect(existsSync(join(dir, "platform", "README.md"))).toBe(true);
  });
});
