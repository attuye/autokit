import { describe, expect, it } from "vitest";
import {
  boundaries,
  faker,
  getDataSeed,
  lengthBoundaries,
  runId,
  seedData,
  uniqueEmail,
  uniqueId,
} from "../../templates/platform/packages/qa-data/src/index.ts";

describe("qa-data template: unique values", () => {
  it("builds ids from a clean prefix, the run and a counter, never twice the same", () => {
    const ids = Array.from({ length: 50 }, () => uniqueId("Order #"));
    expect(new Set(ids).size).toBe(50);
    expect(ids[0]).toMatch(new RegExp(`^order-${runId}-\\d+-[0-9a-f]{6}$`));
  });

  it("makes emails on a safe domain", () => {
    expect(uniqueEmail("customer")).toMatch(new RegExp(`^qa-customer-${runId}-\\d+-[0-9a-f]{6}@example\\.com$`));
    expect(uniqueEmail("admin", "test.local")).toMatch(/@test\.local$/);
  });
});

describe("qa-data template: seeded faker", () => {
  it("repeats the same data for the same seed", () => {
    seedData(42);
    const first = [faker.person.fullName(), faker.number.int(1000)];
    seedData(42);
    expect([faker.person.fullName(), faker.number.int(1000)]).toEqual(first);
    expect(getDataSeed()).toBe(42);
  });
});

describe("qa-data template: boundaries", () => {
  it("gives the four values around a numeric range", () => {
    expect(boundaries(1, 1000)).toEqual({ belowMin: 0, min: 1, max: 1000, aboveMax: 1001 });
  });

  it("uses the field's step without float noise", () => {
    expect(boundaries(0.1, 99.99, 0.01)).toEqual({ belowMin: 0.09, min: 0.1, max: 99.99, aboveMax: 100 });
  });

  it("gives texts of the boundary lengths", () => {
    const b = lengthBoundaries(8, 72);
    expect([b.belowMin.length, b.min.length, b.max.length, b.aboveMax.length]).toEqual([7, 8, 72, 73]);
    expect(lengthBoundaries(0, 3, "x")).toEqual({ belowMin: "", min: "", max: "xxx", aboveMax: "xxxx" });
  });

  it("rejects a range the wrong way round", () => {
    expect(() => boundaries(10, 1)).toThrow(/min 10 is greater than max 1/);
    expect(() => lengthBoundaries(5, 2)).toThrow(/0 <= min <= max/);
  });
});
