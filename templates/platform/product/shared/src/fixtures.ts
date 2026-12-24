import { baseTest } from "@scope/qa-playwright";
import { create__Product__Api, type __Product__Api } from "./api/client";
import type { __Product__Session } from "./api/session";
import { load__Product__Config } from "./config";

// Fixtures for every test: add page objects or a logged-in page here
export interface __Product__TestFixtures {}

// Created once per worker and shared by its tests
export interface __Product__WorkerFixtures {
  api: __Product__Api;
  adminSession: __Product__Session;
}

// Everything from baseTest (data seed, page errors, accessibility) plus __product__'s own fixtures
export const test = baseTest.extend<__Product__TestFixtures, __Product__WorkerFixtures>({
  api: [
    async ({}, use) => {
      await use(create__Product__Api());
    },
    { scope: "worker" },
  ],

  adminSession: [
    async ({ api }, use) => {
      const { admin } = load__Product__Config();
      if (!admin) throw new Error("Set __PRODUCT___ADMIN_EMAIL and __PRODUCT___ADMIN_PASSWORD to use adminSession");
      await use(api.session(admin));
    },
    { scope: "worker" },
  ],
});

export { expect } from "@scope/qa-playwright";
