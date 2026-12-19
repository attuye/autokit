import { baseEnvSchema, baseUrlSchema, loadEnv, type Services } from "@scope/qa-config";
import { z } from "zod";

// __product__'s settings, from __PRODUCT___* variables in .env or the environment (see .env.example)
const schema = baseEnvSchema
  .extend({
    __PRODUCT___API_BASE_URL: baseUrlSchema,
    __PRODUCT___WEB_BASE_URL: baseUrlSchema.optional(),
    __PRODUCT___ADMIN_EMAIL: z.string().optional(),
    __PRODUCT___ADMIN_PASSWORD: z.string().optional(),
  })
  .transform((env) => ({
    testEnv: env.TEST_ENV,
    httpTimeoutMs: env.HTTP_TIMEOUT_MS,
    // One backend: every client uses "default". A product with one service per module adds entries here.
    services: { default: { baseUrl: env.__PRODUCT___API_BASE_URL } } satisfies Services,
    webBaseUrl: env.__PRODUCT___WEB_BASE_URL,
    admin:
      env.__PRODUCT___ADMIN_EMAIL && env.__PRODUCT___ADMIN_PASSWORD
        ? { email: env.__PRODUCT___ADMIN_EMAIL, password: env.__PRODUCT___ADMIN_PASSWORD }
        : undefined,
  }));

export type __Product__Config = z.output<typeof schema>;

export function load__Product__Config(): Readonly<__Product__Config> {
  return loadEnv(schema, { name: "__product__" });
}
