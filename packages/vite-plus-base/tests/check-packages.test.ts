import { describe, expect, it } from "vite-plus/test";

import { checkRegistry, formatCheckPackagesReport } from "../src/check-packages.ts";
import type { WorkspaceRegistry } from "../src/registry.ts";

const registry: WorkspaceRegistry = {
  apps: { web: {} },
  packages: {
    auth: { public: false },
    lib: { public: true },
  },
};

function input(overrides: Partial<Parameters<typeof checkRegistry>[0]> = {}) {
  return {
    registry,
    workspacePackageDirs: ["apps/web", "packages/auth", "packages/lib"],
    existingDirectories: new Set(["apps/web", "packages/auth", "packages/lib"]),
    packages: new Map([
      ["apps/web", { manifest: { private: true } }],
      ["packages/auth", { manifest: { private: true } }],
      ["packages/lib", { manifest: {} }],
    ]),
    ...overrides,
  };
}

describe("check-packages", () => {
  it("accepts a registry that matches the workspace", () => {
    expect(checkRegistry(input())).toEqual([]);
  });

  it("names an undeclared workspace package", () => {
    const violations = checkRegistry(
      input({
        workspacePackageDirs: ["apps/web", "packages/auth", "packages/lib", "packages/extra"],
        existingDirectories: new Set([
          "apps/web",
          "packages/auth",
          "packages/lib",
          "packages/extra",
        ]),
      }),
    );

    expect(formatCheckPackagesReport(violations)).toContain(
      "check-packages: packages/extra is a workspace package and is not declared. Add it to defineWorkspaceConfig({ packages: { extra: { public: false } } }).",
    );
  });

  it("names a declared folder that is missing", () => {
    const violations = checkRegistry(
      input({
        existingDirectories: new Set(["apps/web", "packages/lib"]),
        workspacePackageDirs: ["apps/web", "packages/lib"],
        packages: new Map([
          ["apps/web", { manifest: { private: true } }],
          ["packages/lib", { manifest: {} }],
        ]),
      }),
    );

    expect(violations).toContain(
      "packages.auth is declared but packages/auth does not exist. Create packages/auth or remove packages.auth from defineWorkspaceConfig.",
    );
  });

  it("rejects a package outside apps and packages", () => {
    expect(
      checkRegistry(
        input({
          workspacePackageDirs: ["apps/web", "packages/auth", "packages/lib", "tools/cli"],
        }),
      ).join("\n"),
    ).toContain("tools/cli is a workspace package outside apps/<name> and packages/<name>.");
  });

  it("rejects an app that lives under packages", () => {
    const violations = checkRegistry(
      input({
        workspacePackageDirs: ["packages/web", "packages/auth", "packages/lib"],
        existingDirectories: new Set(["packages/web", "packages/auth", "packages/lib"]),
        packages: new Map([
          ["packages/web", { manifest: { private: true } }],
          ["packages/auth", { manifest: { private: true } }],
          ["packages/lib", { manifest: {} }],
        ]),
      }),
    );

    expect(violations.join("\n")).toContain(
      "web is declared as an app (apps.web) but the workspace package is packages/web. Move it to apps/web.",
    );
  });

  it("rejects private that disagrees with the registry", () => {
    const violations = checkRegistry(
      input({
        packages: new Map([
          ["apps/web", { manifest: {} }],
          ["packages/auth", { manifest: { private: true } }],
          ["packages/lib", { manifest: { private: true } }],
        ]),
      }),
    );

    expect(violations.join("\n")).toContain("apps/web/package.json omits private");
    expect(violations.join("\n")).toContain("Run vp run bingo to sync it.");
    expect(violations.join("\n")).toContain("packages.lib.public is true");
  });
});
