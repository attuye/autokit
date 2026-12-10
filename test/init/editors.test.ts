import { describe, expect, it } from "vitest";
import { addReporter, ensureGitignore, ensureRetries } from "../../src/modules/init/editors.js";

const R = '["@addisverify/autokit/reporter"]';

describe("addReporter", () => {
  it("adds to a reporter array", () => {
    const { text, status } = addReporter(`export default defineConfig({ reporter: [["list"]] });`);
    expect(status).toBe("added");
    expect(text).toContain(`reporter: [${R}, ["list"]]`);
  });

  it("turns a single reporter string into an array", () => {
    const { text } = addReporter(`export default defineConfig({ reporter: 'html' });`);
    expect(text).toContain(`reporter: [["html"], ${R}]`);
  });

  it("adds a reporter when there is none", () => {
    const { text, status } = addReporter(`export default defineConfig({\n  testDir: "./tests",\n});`);
    expect(status).toBe("added");
    expect(text).toContain(`reporter: [["list"], ${R}],`);
  });

  it("does nothing when it is already there", () => {
    const input = `export default defineConfig({ reporter: [${R}] });`;
    expect(addReporter(input)).toEqual({ text: input, status: "already" });
  });

  it("leaves conditional reporters for a human", () => {
    const input = `export default defineConfig({ reporter: process.env.CI ? "dot" : "list" });`;
    expect(addReporter(input)).toEqual({ text: input, status: "manual" });
  });
});

describe("ensureRetries", () => {
  it("never changes an existing value", () => {
    const input = `export default defineConfig({ retries: process.env.CI ? 2 : 0 });`;
    expect(ensureRetries(input)).toEqual({ text: input, status: "present", value: "process.env.CI ? 2 : 0" });
  });

  it("adds retries: 1 when missing", () => {
    expect(ensureRetries(`export default defineConfig({\n});`).text).toContain("retries: 1,");
  });
});

describe("ensureGitignore", () => {
  it("appends .autokit/ on a new line", () => {
    expect(ensureGitignore("node_modules/")).toEqual({ text: "node_modules/\n.autokit/\n", status: "added" });
  });

  it("creates content for a missing file", () => {
    expect(ensureGitignore("").text).toBe(".autokit/\n");
  });

  it("recognizes an existing entry", () => {
    expect(ensureGitignore("node_modules/\n/.autokit\n").status).toBe("already");
  });
});
