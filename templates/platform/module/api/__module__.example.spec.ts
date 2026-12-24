import { expect, test } from "@scope/__product__";

// An example to replace with __module__'s real API tests. Clients belong in @scope/__product__ (src/api/clients),
// so every module of __product__ can use them.
test.describe("__module__: API", () => {
  test("the API is up", async ({ api }) => {
    // Change the path to __product__'s health or status endpoint
    expect(await api.raw("get", "/health")).toHaveStatus(200);
  });
});
