import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSpec } from "../../src/modules/api/loader.js";

const SPEC = {
  openapi: "3.0.3",
  info: { title: "Mini", version: "1" },
  servers: [{ url: "/api/v3" }], // relative, like the Petstore's
  paths: { "/pets": { get: { operationId: "listPets", responses: { "200": { description: "ok" } } } } },
};

let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    if (req.url === "/api/v3/openapi.json") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(SPEC));
    } else if (req.url === "/openapi.yaml") {
      res.end(readFileSync("test/fixtures/mini-api.yaml", "utf8"));
    } else if (req.url === "/broken.json") {
      res.end("{ not valid: [");
    } else {
      res.statusCode = 404;
      res.end("not found");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

describe("loadSpec", () => {
  it("loads from a local URL and keeps the port in a relative server URL", async () => {
    const spec = await loadSpec(`${base}/api/v3/openapi.json`);
    expect(spec.baseUrl).toBe(`${base}/api/v3`);
    expect(spec.operations.map((o) => o.id)).toEqual(["listPets"]);
  });

  it("loads YAML over HTTP", async () => {
    const spec = await loadSpec(`${base}/openapi.yaml`);
    expect(spec.operations.length).toBeGreaterThan(0);
  });

  it("names the HTTP status when the download fails", async () => {
    await expect(loadSpec(`${base}/missing.json`)).rejects.toThrow(/HTTP 404/);
  });

  it("says when the content isn't JSON or YAML", async () => {
    await expect(loadSpec(`${base}/broken.json`)).rejects.toThrow(/not valid JSON or YAML/);
  });

  it("names the connection error when nothing is listening", async () => {
    // A valid port with nothing on it (fetch refuses unsafe ports like 1 before even connecting)
    const port = await new Promise<number>((resolve) => {
      const s = createServer();
      s.listen(0, "127.0.0.1", () => {
        const p = (s.address() as AddressInfo).port;
        s.close(() => resolve(p));
      });
    });
    await expect(loadSpec(`http://127.0.0.1:${port}/openapi.json`)).rejects.toThrow(/ECONNREFUSED/);
  }, 15_000); // Windows retries refused connections for a few seconds

  it("names a missing file", async () => {
    await expect(loadSpec("does-not-exist.yaml")).rejects.toThrow(/ENOENT/);
  });
});
