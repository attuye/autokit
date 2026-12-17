import { randomUUID } from "node:crypto";

// Marks all data one test run creates, so it can be found (and cleaned up) later. Set QA_RUN_ID in CI
// to use the build number; otherwise each process picks its own (every Playwright worker is a process).
export const runId: string = process.env.QA_RUN_ID ?? randomUUID().slice(0, 8);

let counter = 0;

// "order-3f9a1c2e-1-b71e04": prefix, run, a counter for this process, and a random part, so values
// never collide across parallel workers or with data left over from earlier runs
export function uniqueId(prefix: string): string {
  counter += 1;
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9-]/g, "") || "id";
  return `${safePrefix}-${runId}-${counter}-${randomUUID().slice(0, 6)}`;
}

export function uniqueEmail(prefix = "user", domain = "example.com"): string {
  return `qa-${uniqueId(prefix)}@${domain}`;
}
