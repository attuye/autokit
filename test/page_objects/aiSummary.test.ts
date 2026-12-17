import { describe, expect, it } from "vitest";
import { aiSummary, countAiRenames } from "../../src/modules/page_objects/generate.js";
import type { PageObjectMember } from "../../src/modules/page_objects/template.js";

const member = (prop: string) => ({ prop }) as PageObjectMember;

describe("countAiRenames", () => {
  it("counts a rename that stable names undid as overridden, not renamed", () => {
    const kept = member("textboxInput"); // AI said usernameInput, stable names restored textboxInput
    const renamed = member("signInButton"); // AI rename survived
    const untouched = member("passwordInput");
    const before = new Map([
      [kept, "textboxInput"],
      [renamed, "button"],
      [untouched, "passwordInput"],
    ]);
    const afterAi = new Map([
      [kept, "usernameInput"],
      [renamed, "signInButton"],
      [untouched, "passwordInput"],
    ]);
    expect(countAiRenames([kept, renamed, untouched], before, afterAi)).toEqual({ aiRenamed: 1, aiOverridden: 1 });
  });
});

describe("aiSummary", () => {
  it("explains overridden suggestions", () => {
    expect(aiSummary({ aiRenamed: 0, aiOverridden: 3, flows: 1 })).toBe(
      " · AI: 0 renamed (3 suggestions kept previous names; --fresh-names to accept them), 1 flow",
    );
  });

  it("stays short when nothing was overridden", () => {
    expect(aiSummary({ aiRenamed: 2, aiOverridden: 0, flows: 2 })).toBe(" · AI: 2 renamed, 2 flows");
  });
});
