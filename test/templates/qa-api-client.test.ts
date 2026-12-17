import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  ApiError,
  BaseSession,
  ContractError,
  HttpClient,
  ServiceRegistry,
  urlPath,
} from "../../templates/platform/packages/qa-api-client/src/index.ts";

// A tiny API: echoes what it received, plus a few fixed answers
let server: Server;
let base: string;
let logins = 0;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const json = (status: number, data: unknown) => {
        res.writeHead(status, { "content-type": "application/json", "x-trace-id": "t-1" });
        res.end(JSON.stringify(data));
      };
      const url = new URL(req.url!, "http://x");
      if (url.pathname === "/login") {
        logins++;
        setTimeout(() => json(200, { accessToken: `token-${logins}` }), 20);
      } else if (url.pathname === "/missing") json(404, { message: "not found" });
      else if (url.pathname === "/text") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("plain words");
      } else if (url.pathname === "/slow") setTimeout(() => json(200, {}), 500);
      else
        json(200, {
          method: req.method,
          path: url.pathname,
          query: Object.fromEntries(url.searchParams),
          auth: req.headers.authorization ?? null,
          body: body ? JSON.parse(body) : null,
        });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));

const echoSchema = z.object({ method: z.string(), path: z.string() }).loose();

describe("qa-api-client template: HttpClient", () => {
  it("sends method, query, token and JSON body, and parses the JSON reply", async () => {
    const http = new HttpClient(base, 2000);
    const res = await http.raw("post", "/orders", {
      token: "abc",
      query: { page: 2, draft: true, skip: undefined },
      body: { product: "Lamp" },
    });
    expect(res.status).toBe(200);
    expect(res.headers["x-trace-id"]).toBe("t-1");
    expect(res.body).toEqual({
      method: "POST",
      path: "/orders",
      query: { page: "2", draft: "true" },
      auth: "Bearer abc",
      body: { product: "Lamp" },
    });
  });

  it("returns non-JSON bodies as text", async () => {
    expect((await new HttpClient(base, 2000).raw("get", "/text")).body).toBe("plain words");
  });

  it("expect() returns the typed body when status and shape are right", async () => {
    const res = await new HttpClient(base, 2000).expect("get", "/items", {
      expectedStatus: [200],
      schema: echoSchema,
      schemaName: "Echo",
    });
    expect(res.data.path).toBe("/items");
  });

  it("throws ApiError with the request, both statuses and the body", async () => {
    const call = new HttpClient(base, 2000).expect("get", "/missing", {
      expectedStatus: [200],
      schema: echoSchema,
      schemaName: "Echo",
    });
    await expect(call).rejects.toBeInstanceOf(ApiError);
    await expect(call).rejects.toThrow(/GET .*\/missing\nExpected status: 200\nReceived status: 404[\s\S]*not found/);
  });

  it("throws ContractError naming the schema when the shape is wrong", async () => {
    const call = new HttpClient(base, 2000).expect("get", "/items", {
      expectedStatus: [200],
      schema: z.object({ id: z.uuid() }),
      schemaName: "Order",
    });
    await expect(call).rejects.toBeInstanceOf(ContractError);
    await expect(call).rejects.toThrow(/does not match the Order contract/);
  });

  it("explains a request that got no response", async () => {
    const closed = createServer();
    await new Promise<void>((r) => closed.listen(0, "127.0.0.1", r));
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((r) => closed.close(() => r())); // free port, nothing listening

    await expect(new HttpClient(`http://127.0.0.1:${port}`, 2000).raw("get", "/x")).rejects.toThrow(
      /GET .* failed before a response: .*ECONNREFUSED.*Is the API running\?/,
    );
    await expect(new HttpClient(base, 100).raw("get", "/slow")).rejects.toThrow(/timed out after 100 ms/);
  });
});

describe("qa-api-client template: urlPath", () => {
  it("encodes every inserted value", () => {
    expect(urlPath`/orders/${"a/b c"}/items/${7}`).toBe("/orders/a%2Fb%20c/items/7");
  });
});

describe("qa-api-client template: BaseSession", () => {
  class ShopSession extends BaseSession {
    protected async login(): Promise<string> {
      const res = await this.http.expect("post", "/login", {
        body: this.credentials,
        expectedStatus: [200],
        schema: z.object({ accessToken: z.string() }),
        schemaName: "LoginResponse",
      });
      return res.data.accessToken;
    }
  }

  it("logs in once, even for parallel requests, and again after clearToken()", async () => {
    logins = 0;
    const session = new ShopSession(new HttpClient(base, 2000), { email: "a@example.com", password: "x" });
    const tokens = await Promise.all([session.getToken(), session.getToken(), session.getToken()]);
    expect(tokens).toEqual(["token-1", "token-1", "token-1"]);
    expect(logins).toBe(1);

    session.clearToken();
    expect(await session.getToken()).toBe("token-2");
  });
});

describe("qa-api-client template: ServiceRegistry", () => {
  it("falls back to default for a service that is not configured", () => {
    const services = new ServiceRegistry(
      { default: { baseUrl: "http://api" }, orders: { baseUrl: "http://orders" } },
      1000,
    );
    expect(services.http().baseUrl).toBe("http://api");
    expect(services.http("orders").baseUrl).toBe("http://orders");
    expect(services.http("billing").baseUrl).toBe("http://api");
    expect(services.http("billing")).toBe(services.http()); // one client per service
  });

  it("names what is configured when there is no default", () => {
    expect(() => new ServiceRegistry({ orders: { baseUrl: "http://orders" } }, 1000).http("users")).toThrow(
      /No "users" service and no "default" service. Configured: orders/,
    );
  });
});
