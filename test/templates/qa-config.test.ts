import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  baseEnvSchema,
  baseUrlSchema,
  loadDotenv,
  loadEnv,
} from "../../templates/platform/packages/qa-config/src/index.ts";

const DIR = join("test", ".tmp", "qa-config");
const ENV_FILE = join(DIR, ".env");
const KEYS = ["TEST_ENV", "HTTP_TIMEOUT_MS", "SHOP_API_BASE_URL", "SHOP_WEB_BASE_URL", "SHOP_ADMIN_EMAIL"];
let saved: Record<string, string | undefined>;

// A product's schema, the way a product package builds one
const shopSchema = () =>
  baseEnvSchema.extend({ SHOP_API_BASE_URL: baseUrlSchema, SHOP_ADMIN_EMAIL: z.email() }).transform((env) => ({
    testEnv: env.TEST_ENV,
    services: { default: { baseUrl: env.SHOP_API_BASE_URL } },
    admin: env.SHOP_ADMIN_EMAIL,
  }));

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  for (const k of KEYS) delete process.env[k];
  mkdirSync(DIR, { recursive: true });
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  rmSync(DIR, { recursive: true, force: true });
});

describe("qa-config template: loadEnv", () => {
  it("reads .env, applies defaults and builds the services map", () => {
    writeFileSync(ENV_FILE, "SHOP_API_BASE_URL=http://localhost:3001/api/\nSHOP_ADMIN_EMAIL=admin@example.com\n");
    const cfg = loadEnv(shopSchema(), { name: "shop", envFile: ENV_FILE });
    expect(cfg).toEqual({
      testEnv: "local",
      services: { default: { baseUrl: "http://localhost:3001/api" } },
      admin: "admin@example.com",
    });
    expect(Object.isFrozen(cfg)).toBe(true);
  });

  it("lets the environment win over .env", () => {
    writeFileSync(ENV_FILE, "SHOP_API_BASE_URL=http://from-file\nSHOP_ADMIN_EMAIL=a@example.com\n");
    process.env.SHOP_API_BASE_URL = "https://from-ci.example.com";
    expect(loadEnv(shopSchema(), { envFile: ENV_FILE }).services.default.baseUrl).toBe("https://from-ci.example.com");
  });

  it("caches per schema until reload", () => {
    const schema = shopSchema();
    process.env.SHOP_API_BASE_URL = "http://one";
    process.env.SHOP_ADMIN_EMAIL = "a@example.com";
    const first = loadEnv(schema, { envFile: ENV_FILE });
    process.env.SHOP_API_BASE_URL = "http://two";
    expect(loadEnv(schema, { envFile: ENV_FILE })).toBe(first);
    expect(loadEnv(schema, { envFile: ENV_FILE, reload: true }).services.default.baseUrl).toBe("http://two");
  });

  it("treats empty variables, as copied from .env.example, as not set", () => {
    writeFileSync(ENV_FILE, "TEST_ENV=\nSHOP_API_BASE_URL=http://localhost:3001\nSHOP_WEB_BASE_URL=\n");
    const schema = baseEnvSchema.extend({
      SHOP_API_BASE_URL: baseUrlSchema,
      SHOP_WEB_BASE_URL: baseUrlSchema.optional(),
    });
    const cfg = loadEnv(schema, { envFile: ENV_FILE });
    expect(cfg.TEST_ENV).toBe("local");
    expect(cfg.SHOP_WEB_BASE_URL).toBeUndefined();
  });

  it("names the product, the variable and the missing .env file", () => {
    expect(() => loadEnv(shopSchema(), { name: "shop", envFile: ENV_FILE })).toThrow(
      /Invalid shop configuration:[\s\S]*SHOP_API_BASE_URL[\s\S]*No .env file was found/,
    );
  });
});

describe("qa-config template: loadDotenv", () => {
  it("loads a .env file without overriding variables already set", () => {
    writeFileSync(ENV_FILE, "SHOP_ADMIN_EMAIL=file@example.com\nSHOP_API_BASE_URL=http://from-file\n");
    process.env.SHOP_API_BASE_URL = "http://from-ci";
    expect(loadDotenv(ENV_FILE)).toBe(ENV_FILE);
    expect(process.env.SHOP_ADMIN_EMAIL).toBe("file@example.com");
    expect(process.env.SHOP_API_BASE_URL).toBe("http://from-ci");
  });
});

describe("qa-config template: baseUrlSchema", () => {
  it("removes trailing slashes and rejects non-URLs", () => {
    expect(baseUrlSchema.parse("https://api.example.com//")).toBe("https://api.example.com");
    expect(baseUrlSchema.safeParse("localhost:3000").success).toBe(false);
  });
});
