import { describe, expect, it } from "vitest";
import type { Fingerprint } from "../../src/core/fingerprint.js";
import { actionName } from "../../src/modules/page_objects/naming.js";
import { applyStableNames } from "../../src/modules/page_objects/stableNames.js";
import type { ActionKind, PageObjectMember } from "../../src/modules/page_objects/template.js";

const member = (prop: string, fp: Fingerprint, kind: ActionKind = "click"): PageObjectMember => ({
  prop,
  locatorCode: "getByRole(...)",
  unique: true,
  role: fp.role ?? null,
  label: fp.name ?? "",
  action: { kind, name: actionName(kind, prop) },
  fingerprint: fp,
});

const save = (extra: Fingerprint = {}): Fingerprint => ({ role: "button", name: "Save", form: "profile", ...extra });

describe("applyStableNames", () => {
  it("keeps the previous name, and the method name follows", () => {
    const m = member("loginButton", { tag: "button", role: "button", name: "Login", form: "login" });
    const kept = applyStableNames([m], { submitLoginButton: { fingerprint: m.fingerprint! } });
    expect(kept).toBe(1);
    expect(m.prop).toBe("submitLoginButton");
    expect(m.action!.name).toBe("clickSubmitLogin");
  });

  it("numbers a new element whose fresh name collides with a kept one", () => {
    const old = member("saveButton", save());
    const fresh = member("saveButton", save({ form: "settings" }));
    applyStableNames([old, fresh], { saveButton: { fingerprint: save() } });
    expect(old.prop).toBe("saveButton");
    expect(fresh.prop).toBe("saveButton2");
  });

  it("assigns a previous name to only one element: the strongest match", () => {
    const exact = member("saveButton", save());
    const similar = member("saveDraftButton", save({ name: "Save draft" }));
    applyStableNames([exact, similar], { saveButton: { fingerprint: save() } });
    expect(exact.prop).toBe("saveButton");
    expect(similar.prop).toBe("saveDraftButton");
  });

  it("does not rename when nothing matches well enough", () => {
    const m = member("deleteButton", { role: "button", name: "Delete", form: "danger" });
    const kept = applyStableNames([m], { saveButton: { fingerprint: save() } });
    expect(kept).toBe(0);
    expect(m.prop).toBe("deleteButton");
  });
});
