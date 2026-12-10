import { test, expect } from "@playwright/test";

test("always passes", async () => {
  expect(1 + 1).toBe(2);
});

test("sometimes fails", async () => {
  expect(Math.random()).toBeGreaterThan(0.4);
});

test("always fails", async () => {
  expect("autokit").toBe("autokat");
});
