import { describe, expect, it } from "vite-plus/test";

import {
  defaultDevEngines,
  defaultEngines,
  formatPackageJson,
  mergeDevDependencies,
  mergeDevEngines,
  mergeEngines,
  ROOT_CHECK_ALL_SCRIPT,
  ROOT_TEST_SCRIPT,
  rootCheckAllScript,
  workspaceHasPackageCheckAll,
} from "../template/src/blocks/blockPackageJson/package-json.ts";

const rootScripts = {
  test: ROOT_TEST_SCRIPT,
  "check-all": ROOT_CHECK_ALL_SCRIPT,
};

describe("package-json helpers", () => {
  it("merges devDependencies without removing existing entries", () => {
    expect(mergeDevDependencies({ vite: "catalog:" }, { "dependency-cruiser": "^18.5.0" })).toEqual(
      {
        vite: "catalog:",
        "dependency-cruiser": "^18.5.0",
      },
    );
  });

  it("keeps an existing specifier and does not copy a dependency into devDependencies", () => {
    expect(
      mergeDevDependencies(
        { vite: "catalog:" },
        { vite: "^8.0.0", "repo-tool": "^1.0.0" },
        new Set(["vite", "webapp-kit"]),
      ),
    ).toEqual({
      vite: "catalog:",
      "repo-tool": "^1.0.0",
    });
  });

  it("adds default devEngines and engines when missing", () => {
    expect(mergeDevEngines(undefined)).toEqual(defaultDevEngines);
    expect(mergeEngines(undefined)).toEqual(defaultEngines);
  });

  it("applies default devEngines over existing values", () => {
    expect(
      mergeDevEngines({
        packageManager: { name: "pnpm", version: "11.9.0" },
        runtime: { name: "node", version: "24.18.0", onFail: "download" },
      }),
    ).toEqual(defaultDevEngines);
  });

  it("sets package name from template options", () => {
    expect(
      formatPackageJson(
        { devDependencies: { vite: "catalog:" } },
        {
          name: "my-workspace",
          devDependencies: {
            vite: "catalog:",
            "dependency-cruiser": "^18.5.0",
          },
          devEngines: defaultDevEngines,
          engines: defaultEngines,
        },
      ),
    ).toBe(
      `${JSON.stringify(
        {
          name: "my-workspace",
          devDependencies: {
            vite: "catalog:",
            "dependency-cruiser": "^18.5.0",
          },
          scripts: rootScripts,
          devEngines: defaultDevEngines,
          engines: defaultEngines,
        },
        null,
        2,
      )}\n`,
    );
  });

  it("preserves unrelated package.json fields", () => {
    expect(
      formatPackageJson(
        {
          name: "jk",
          private: true,
          type: "module",
          scripts: { check: "vp check" },
          devEngines: {
            packageManager: { name: "pnpm", version: "12.23.0" },
          },
          engines: { node: ">=26.13.1" },
          devDependencies: { vite: "catalog:" },
        },
        {
          devDependencies: {
            vite: "catalog:",
            "dependency-cruiser": "^18.5.0",
          },
          devEngines: defaultDevEngines,
          engines: defaultEngines,
        },
      ),
    ).toBe(
      `${JSON.stringify(
        {
          name: "jk",
          private: true,
          type: "module",
          scripts: { check: "vp check", ...rootScripts },
          devEngines: {
            packageManager: {
              name: "pnpm",
              version: "12.23.0",
              onFail: "download",
            },
            runtime: defaultDevEngines.runtime,
          },
          engines: { node: ">=26.13.1" },
          devDependencies: {
            vite: "catalog:",
            "dependency-cruiser": "^18.5.0",
          },
        },
        null,
        2,
      )}\n`,
    );
  });

  it("detects a non-root package.json check-all script and ignores the root script", () => {
    expect(rootCheckAllScript(false)).toBe(
      "vp check --continue-on-error && vp run check-packages && vp test",
    );
    expect(rootCheckAllScript(true)).toBe(
      "vp check --continue-on-error && vp run check-packages && vp test && vp run -r check-all",
    );
    expect(
      workspaceHasPackageCheckAll({
        "package.json": JSON.stringify({ scripts: { "check-all": "vp check" } }),
        packages: {
          lib: {
            "package.json": [
              JSON.stringify({ name: "lib", scripts: { "check-all": "node check.js" } }),
            ],
          },
        },
      }),
    ).toBe(true);
    expect(
      workspaceHasPackageCheckAll({
        "package.json": JSON.stringify({ scripts: { "check-all": "vp check" } }),
        packages: { lib: { "package.json": JSON.stringify({ name: "lib" }) } },
      }),
    ).toBe(false);
  });
});
