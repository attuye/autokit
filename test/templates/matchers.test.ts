import { ApiError, type RawResponse } from "@scope/qa-api-client";
import { describe, expect as vitestExpect, it } from "vitest";
import { expect } from "../../templates/platform/packages/qa-playwright/src/matchers";

const response = (status: number): RawResponse => ({
  status,
  body: { message: "nope" },
  headers: {},
  details: { method: "GET", url: "http://localhost/api/orders/x", status, body: { message: "nope" } },
});
const apiError = (status: number) =>
  new ApiError({ method: "GET", url: "http://localhost/api/orders/x", status, body: "" }, [200]);

describe("toHaveStatus", () => {
  it("passes on the status of a raw response or an ApiError", () => {
    expect(response(404)).toHaveStatus(404);
    expect(apiError(409)).toHaveStatus(409);
    expect(response(200)).not.toHaveStatus(404);
  });

  it("fails with the request, the status and the body", () => {
    vitestExpect(() => expect(response(500)).toHaveStatus(200)).toThrow(
      /Expected status 200, but the API returned 500[\s\S]*GET http:\/\/localhost\/api\/orders\/x[\s\S]*nope/,
    );
    vitestExpect(() => expect("text").toHaveStatus(200)).toThrow("Expected an ApiError or raw response");
  });
});

describe("toFailWithStatus", () => {
  it("passes when the call fails with that status", async () => {
    await expect(Promise.reject(apiError(404))).toFailWithStatus(404);
  });

  it("fails when the call succeeds, fails with another status, or throws something else", async () => {
    await vitestExpect(expect(Promise.resolve({ id: 1 })).toFailWithStatus(404)).rejects.toThrow(
      "Expected the call to fail with status 404, but it succeeded",
    );
    await vitestExpect(expect(Promise.reject(apiError(500))).toFailWithStatus(404)).rejects.toThrow(
      "Expected status 404, but the API returned 500",
    );
    await vitestExpect(expect(Promise.reject(new Error("socket hang up"))).toFailWithStatus(404)).rejects.toThrow(
      "the call threw:\nError: socket hang up",
    );
  });
});
