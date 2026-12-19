import { existsSync } from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

export interface LoadEnvOptions {
  /** Named in error messages, e.g. "product1". */
  name?: string;
  /** Defaults to QA_ENV_FILE, then .env in the current folder. */
  envFile?: string;
  /** Read the environment again instead of returning the cached result. */
  reload?: boolean;
}

const cache = new Map<z.ZodType, unknown>();

// Reads .env plus the environment and checks them against a schema. Variables already set in the
// environment win over .env, so CI secrets override a local file. A variable left empty (NAME= as in
// .env.example) counts as not set, so optional ones stay optional. The result is cached per schema.
export function loadDotenv(envFile?: string): string {
  const file = envFile ?? process.env.QA_ENV_FILE ?? path.resolve(process.cwd(), ".env");
  dotenv.config({ path: file, quiet: true });
  return file;
}
// Reads .env plus the environment and checks them against a schema. Variables already set in the
// environment win over .env, so CI secrets override a local file. The result is cached per schema.
export function loadEnv<S extends z.ZodType>(schema: S, options: LoadEnvOptions = {}): Readonly<z.output<S>> {
  if (cache.has(schema) && !options.reload) return cache.get(schema) as z.output<S>;

  const envFile = loadDotenv(options.envFile);

  const set = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ""));
  const result = schema.safeParse(set);
  if (!result.success) {
    const where = existsSync(envFile)
      ? `Values were read from ${envFile} and the environment.`
      : `No .env file was found at ${envFile}. Copy .env.example to .env, or set the variables in the environment.`;
    throw new Error(`Invalid ${options.name ?? "QA"} configuration:\n${z.prettifyError(result.error)}\n${where}`);
  }

  const value = Object.freeze(result.data);
  cache.set(schema, value);
  return value;
}
