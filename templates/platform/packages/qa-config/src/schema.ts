import { z } from "zod";

export const testEnvironments = ["local", "ci", "staging"] as const;

// Variables every product shares. A product extends this with its own, prefixed ones:
//   baseEnvSchema.extend({ PRODUCT1_API_BASE_URL: baseUrlSchema })
export const baseEnvSchema = z.object({
  TEST_ENV: z.enum(testEnvironments).default("local"),
  HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
});

// An http(s) URL without a trailing slash, so base URL + "/path" never has "//".
// The protocol check matters: plain z.url() accepts "localhost:3000" ("localhost:" as the scheme).
export const baseUrlSchema = z.url({ protocol: /^https?$/ }).transform((url) => url.replace(/\/+$/, ""));

// One backend a product's tests call. A product with one backend has a single "default" service.
export interface ServiceConfig {
  baseUrl: string;
}
export type Services = Record<string, ServiceConfig>;
