import { expect as base } from "@playwright/test";
import { ApiError, type RawResponse } from "@scope/qa-api-client";

function isRawResponse(value: unknown): value is RawResponse {
  return typeof value === "object" && value !== null && "status" in value && "details" in value;
}

const describeThrown = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error));

// API status matchers, for every product:
//   expect(await api.raw("get", "/orders/x")).toHaveStatus(404)      a raw response (or an ApiError)
//   await expect(session.orders.get(id)).toFailWithStatus(404)       a call that should fail
// toFailWithStatus exists because Playwright's types leave custom matchers out after .rejects, so
// "await expect(p).rejects.toHaveStatus(404)" runs but does not type-check.
export const expect = base.extend({
  toHaveStatus(received: unknown, expected: number) {
    let actual: number;
    let details: string;
    if (received instanceof ApiError) {
      actual = received.status;
      details = received.message;
    } else if (isRawResponse(received)) {
      actual = received.status;
      const { method, url, body } = received.details;
      details = `${method} ${url}\nReceived status: ${actual}\nResponse body: ${JSON.stringify(body, null, 2)}`;
    } else {
      return {
        pass: false,
        name: "toHaveStatus",
        message: () =>
          `Expected an ApiError or raw response with status ${expected}, but got:\n${describeThrown(received)}`,
      };
    }
    const pass = actual === expected;
    return {
      pass,
      name: "toHaveStatus",
      expected,
      actual,
      message: () =>
        pass
          ? `Expected status not to be ${expected}.\n\n${details}`
          : `Expected status ${expected}, but the API returned ${actual}.\n\n${details}`,
    };
  },

  async toFailWithStatus(received: Promise<unknown>, expected: number) {
    let value: unknown;
    try {
      value = await received;
    } catch (error) {
      if (!(error instanceof ApiError)) {
        return {
          pass: false,
          name: "toFailWithStatus",
          message: () => `Expected an API error with status ${expected}, but the call threw:\n${describeThrown(error)}`,
        };
      }
      const pass = error.status === expected;
      return {
        pass,
        name: "toFailWithStatus",
        expected,
        actual: error.status,
        message: () =>
          pass
            ? `Expected the call not to fail with status ${expected}.\n\n${error.message}`
            : `Expected status ${expected}, but the API returned ${error.status}.\n\n${error.message}`,
      };
    }
    return {
      pass: false,
      name: "toFailWithStatus",
      message: () =>
        `Expected the call to fail with status ${expected}, but it succeeded with:\n${JSON.stringify(value, null, 2)}`,
    };
  },
});
