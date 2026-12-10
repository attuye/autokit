import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildUiConfig, nameFromPath, parsePages } from "../../src/modules/init/configFile.js";
import { loadUiConfig } from "../../src/modules/ui/config.js";

describe("nameFromPath", () => {
  it.each([
    ["/login", "LoginPage"],
    ["/customers/new", "CustomersNewPage"],
    ["/users/42/edit", "UsersEditPage"],
    ["/orders/:id", "OrdersPage"],
    ["/index.html", "IndexPage"],
    ["/", "HomePage"],
  ])("%s → %s", (path, name) => {
    expect(nameFromPath(path)).toBe(name);
  });
});

describe("parsePages", () => {
  it("trims, adds leading slashes and removes duplicates", () => {
    expect(parsePages(" dashboard, /settings ,/dashboard,")).toEqual(["/dashboard", "/settings"]);
  });
});

describe("buildUiConfig", () => {
  it("puts the login page first without a session, and the rest behind login", () => {
    const cfg = buildUiConfig({
      baseUrl: "https://app.example.com/",
      loginPath: "/login",
      pages: ["/dashboard", "/login"],
      ai: false,
    });
    expect(cfg).toEqual({
      baseUrl: "https://app.example.com",
      auth: ".autokit/auth.json",
      pages: [
        { name: "LoginPage", path: "/login", auth: false },
        { name: "DashboardPage", path: "/dashboard" },
      ],
    });
  });

  it("numbers duplicate names", () => {
    const cfg = buildUiConfig({ baseUrl: "https://x.com", pages: ["/users/1", "/users/2"], ai: false });
    expect(cfg.pages.map((p) => p.name)).toEqual(["UsersPage", "Users2Page"]);
  });

  it("produces a config that gen-ui accepts", async () => {
    const dir = join("test", ".tmp", "init");
    mkdirSync(dir, { recursive: true });
    const file = join(dir, "autokit.ui.json");
    writeFileSync(
      file,
      JSON.stringify(buildUiConfig({ baseUrl: "https://x.com", loginPath: "/login", pages: ["/", "/a/b"], ai: true })),
    );
    const pages = await loadUiConfig(file);
    expect(pages.map((p) => p.name)).toEqual(["LoginPage", "HomePage", "ABPage"]);
    rmSync(dir, { recursive: true, force: true });
  });
});
