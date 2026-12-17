import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { writeOutputs } from "../../src/core/writeOutputs.js";
import { generateClients } from "../../src/modules/api/clientGen.js";
import { loadSpec } from "../../src/modules/api/loader.js";
import type { ApiSpec } from "../../src/modules/api/model.js";
import { generateSchemaFiles } from "../../src/modules/api/schemaGen.js";
import { generateTests } from "../../src/modules/api/testGen.js";
import { generateK6Checks } from "../../src/modules/perf/k6ChecksGen.js";
import { generateK6Client } from "../../src/modules/perf/k6ClientGen.js";
import { generateK6Scenarios } from "../../src/modules/perf/k6ScenarioGen.js";
import { typecheck, typecheckProject } from "./typecheck.js";
import { generateLifecycleTests } from "../../src/modules/api/lifecycleGen.js";

const SPEC = join("test", "fixtures", "mini-api.yaml");
const OUT = join("test", ".tmp", "api");
const read = (path: string) => readFileSync(join(OUT, path), "utf8");

let spec: ApiSpec;

beforeAll(async () => {
  rmSync(OUT, { recursive: true, force: true });
  spec = await loadSpec(SPEC);
  await writeOutputs(
    [
      ...generateClients(spec, "MINI_STORE_BASE_URL"),
      ...generateSchemaFiles(spec),
      ...generateTests(spec),
      ...generateLifecycleTests(spec),
    ],
    OUT,
    { force: true, quiet: true },
  );
  await writeOutputs(
    [...generateK6Client(spec, "MINI_STORE_BASE_URL"), generateK6Checks(spec), ...generateK6Scenarios(spec)],
    join(OUT, "perf"),
    { force: true, quiet: true },
  );
});

describe("loadSpec on tricky input", () => {
  it("finds every operation and derives a missing operationId", () => {
    expect(spec.operations.map((o) => o.id)).toEqual([
      "listItems",
      "createItem",
      "getItem",
      "deleteItemsItemId",
      "login",
    ]);
  });

  it("merges path-level parameters into each operation", () => {
    const del = spec.operations.find((o) => o.id === "deleteItemsItemId")!;
    expect(del.params.map((p) => p.name)).toEqual(["item-id"]);
  });
});

describe("gen-api output", () => {
  it("compiles", () => {
    expect(typecheck(OUT, { exclude: ["perf"] })).toEqual([]);
  }, 60_000);

  it("warns about a missing base URL only in the main Playwright process", () => {
    // Playwright sets TEST_WORKER_INDEX in every worker; without this guard each worker repeats the warning
    const base = read("clients/base.ts");
    const guard = base.indexOf("if (!process.env.TEST_WORKER_INDEX)");
    expect(guard).toBeGreaterThan(-1);
    expect(base.indexOf("console.warn(", guard)).toBeGreaterThan(guard);
    expect(base.indexOf("throw new Error")).toBeLessThan(guard); // AUTOKIT_REQUIRE_BASE_URL still fails everywhere
  });

  it("turns dashed path params into identifiers and encodes them", () => {
    const client = read("clients/ItemsClient.ts");
    expect(client).toContain("async getItem(itemId: number");
    expect(client).toContain("encodeURIComponent(String(itemId))");
  });

  it("types enum queries as unions", () => {
    expect(read("clients/ItemsClient.ts")).toContain('status?: "active" | "archived"');
  });

  it("sends form bodies as form data", () => {
    expect(read("clients/AuthClient.ts")).toContain("form: data as any");
  });

  it("generates negative tests only for documented errors", () => {
    const tests = read("tests/items.spec.ts");
    expect(tests).toContain("getItem returns 404 for unknown resource");
    expect(tests).toContain('createItem rejects body without required \\"name\\"');
    expect(tests).not.toContain("listItems returns 404");
  });

  it("leaves readOnly fields out of request bodies", () => {
    const createTest = read("tests/items.spec.ts").split("createItem returns 201")[1].split("test(")[0];
    expect(createTest).toContain('"name": "Widget"');
    expect(createTest).not.toContain('"id"');
  });

  it("chains a lifecycle with the server-generated id", () => {
    const lc = read("tests/items.lifecycle.spec.ts");
    expect(lc).toContain('test.describe.serial("items lifecycle"');
    expect(lc).toContain('id = created["id"];'); // readOnly id: nothing sent, taken from the response
    expect(lc).not.toContain("uniqueId");
    expect(lc).toContain("client.getItem(id)");
  });

  it("checks that deleted data is really gone", () => {
    expect(read("tests/items.lifecycle.spec.ts")).toContain("read after delete returns 404: getItem");
  });
});

describe("gen-k6 output", () => {
  it("compiles with the generated perf/tsconfig.json", () => {
    expect(typecheckProject(join(OUT, "perf", "tsconfig.json"))).toEqual([]);
  }, 60_000);

  it("keeps endpoints that change data commented out", () => {
    const scenario = read("perf/scenarios/items.ts");
    expect(scenario).toMatch(/^\s*group\("listItems"/m);
    expect(scenario).toMatch(/^\s*\/\/ group\("createItem"/m);
  });
});
