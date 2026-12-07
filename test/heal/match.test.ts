import { describe, expect, it } from "vitest";
import { fingerprintToRaw, type Fingerprint } from "../../src/core/fingerprint.js";
import { rankCandidates, scoreCandidate } from "../../src/modules/heal/match.js";

const button = (name: string, extra: Fingerprint = {}): Fingerprint => ({
    tag: "button", role: "button", name, text: name, form: "login", ...extra,
});

describe("scoreCandidate", () => {
    it("gives 100% for an identical element", () => {
        const fp = button("Login");
        expect(scoreCandidate(fp, fingerprintToRaw(fp)).confidence).toBe(1);
    });

    it("proposes a renamed button with the same structure (71%)", () => {
        const s = scoreCandidate(button("Sign in"), fingerprintToRaw(button("Login")));
        expect(s.confidence).toBeCloseTo(0.714, 2);
        expect(s.matched).toEqual(expect.arrayContaining(["role", "form", "tag"]));
    });

    it("leaves an unrelated rename for review (real result: 58%)", () => {
        const s = scoreCandidate(button("Submit"), fingerprintToRaw(button("Login")));
        expect(s.confidence).toBeGreaterThanOrEqual(0.4);
        expect(s.confidence).toBeLessThan(0.6);
    });

    it("penalizes a different kind of element", () => {
        const input = fingerprintToRaw({ tag: "input", role: "textbox", name: "Login", form: "login" });
        const s = scoreCandidate(button("Login"), input);
        expect(s.confidence).toBeLessThan(0.6);
        expect(s.changed.some((c) => c.startsWith("role"))).toBe(true);
    });

    it("lets a stable test id outweigh a changed name", () => {
        const fp = button("Login", { testId: "login-btn" });
        const s = scoreCandidate(fp, fingerprintToRaw(button("Continue", { testId: "login-btn" })));
        expect(s.confidence).toBeGreaterThanOrEqual(0.6);
    });
});

describe("rankCandidates", () => {
    it("puts the best match first", () => {
        const elements = [
            fingerprintToRaw({ tag: "input", role: "textbox", name: "Username", form: "login" }),
            fingerprintToRaw(button("Log in")),
            fingerprintToRaw({ tag: "a", role: "link", name: "Forgot password?" }),
        ];
        expect(rankCandidates(button("Login"), elements)[0].el.name).toBe("Log in");
    });
});