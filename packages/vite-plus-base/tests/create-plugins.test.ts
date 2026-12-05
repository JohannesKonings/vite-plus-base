import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { scaffoldViteConfigSource } from "../template/src/blocks/blockScaffoldViteConfig.ts";
import {
  CREATE_PLUGINS,
  resolvePluginIds,
  type CreatePlugin,
} from "../template/src/plugins/create-plugins.ts";
import {
  reducePluginSelection,
  selectSetupPlugins,
} from "../template/src/plugins/select-plugins.ts";
import {
  ensurePackageGlobs,
  renderScopedConfig,
  wireSelectedPlugins,
  withDevDependencies,
  workspaceUsesCatalog,
} from "../template/src/plugins/wire-plugins.ts";
import { readInvocation } from "../template/run.ts";

const workspacePlugin: CreatePlugin = {
  id: "repo-notes",
  label: "Repo notes",
  packageName: "@example/repo-notes",
  subpath: "./bingo-blocks",
  presetExport: "repoNotes",
  range: "1.2.3",
  scope: "workspace",
};

describe("create plugin selection", () => {
  it("lists cdk-toolbox as an application preset", () => {
    expect(CREATE_PLUGINS).toEqual([
      {
        id: "cdk-toolbox",
        label: "CDK toolbox",
        packageName: "@jaykingson/cdk-toolbox",
        subpath: "./bingo-blocks",
        presetExport: "cdkToolbox",
        range: "0.0.2",
        scope: "application",
        directories: ["cdk-app", "cdk-account-setup"],
      },
    ]);
  });

  it("rejects an unknown plugin id", () => {
    expect(() => resolvePluginIds(["missing"])).toThrow(/Unknown plugin "missing"/);
  });

  it("returns known plugins in list order", () => {
    expect(resolvePluginIds(["cdk-toolbox", "cdk-toolbox"]).map((plugin) => plugin.id)).toEqual([
      "cdk-toolbox",
    ]);
  });

  it("parses --plugins and --no-plugins", () => {
    expect(readInvocation(["--plugins", "cdk-toolbox"])).toMatchObject({
      pluginIds: ["cdk-toolbox"],
      pluginsSpecified: true,
    });
    expect(readInvocation(["--plugins=cdk-toolbox,cdk-toolbox"])).toMatchObject({
      pluginIds: ["cdk-toolbox"],
      pluginsSpecified: true,
    });
    expect(readInvocation(["--plugins", "cdk-toolbox", "--plugins", "cdk-toolbox"])).toMatchObject({
      pluginIds: ["cdk-toolbox"],
    });
    expect(readInvocation(["--no-plugins"])).toMatchObject({
      noPlugins: true,
      pluginsSpecified: true,
    });
    expect(readInvocation([])).toMatchObject({
      pluginsSpecified: false,
    });
  });

  it("rejects combining --plugins with --no-plugins", () => {
    expect(() => readInvocation(["--plugins", "cdk-toolbox", "--no-plugins"])).toThrow(
      /either --plugins or --no-plugins/,
    );
  });

  it("does not prompt when the flag is present or the run is not a terminal", async () => {
    const ask = async () => {
      throw new Error("prompted");
    };

    await expect(
      selectSetupPlugins({ explicit: true, ids: ["cdk-toolbox"], tty: true, ask }),
    ).resolves.toEqual([CREATE_PLUGINS[0]]);
    await expect(selectSetupPlugins({ explicit: false, tty: false, ask })).resolves.toEqual([]);
    await expect(
      selectSetupPlugins({
        explicit: false,
        tty: true,
        ask: async () => ["cdk-toolbox"],
      }),
    ).resolves.toEqual([CREATE_PLUGINS[0]]);
  });

  it("toggles a multiselect with space and confirms with enter", () => {
    const initial = { index: 0, selected: new Set<number>() };
    const toggled = reducePluginSelection(initial, " ", 2);
    expect(toggled.done).toBe(false);
    if (toggled.done) {
      return;
    }
    const moved = reducePluginSelection(
      { index: toggled.index, selected: toggled.selected },
      "\u001b[B",
      2,
    );
    expect(moved).toMatchObject({ done: false, index: 1 });
    if (moved.done) {
      return;
    }
    const confirmed = reducePluginSelection(
      { index: moved.index, selected: moved.selected },
      "\r",
      2,
    );
    expect(confirmed).toEqual({ cancelled: false, done: true, indexes: [0] });
    expect(reducePluginSelection(initial, "\u0003", 2)).toEqual({
      cancelled: true,
      done: true,
      indexes: [],
    });
  });
});

describe("wire selected plugins", () => {
  it("keeps an existing specifier and records a catalog pin", () => {
    const packageJson = {
      devDependencies: { "@jaykingson/vite-plus-base": "catalog:" },
    };
    expect(workspaceUsesCatalog(packageJson, undefined)).toBe(true);
    const result = withDevDependencies(
      packageJson,
      { "@jaykingson/vite-plus-base": "0.0.16", "@jaykingson/cdk-toolbox": "0.0.1" },
      true,
    );

    expect(result.packageJson.devDependencies).toEqual({
      "@jaykingson/vite-plus-base": "catalog:",
      "@jaykingson/cdk-toolbox": "catalog:",
    });
    expect(result.pins).toEqual([
      { catalog: "default", create: true, name: "@jaykingson/vite-plus-base", version: "0.0.16" },
      { catalog: "default", create: true, name: "@jaykingson/cdk-toolbox", version: "0.0.1" },
    ]);
  });

  it("writes a version range when the workspace has no catalog", () => {
    const result = withDevDependencies({}, { "@jaykingson/cdk-toolbox": "0.0.1" }, false);
    expect(result.packageJson.devDependencies).toEqual({ "@jaykingson/cdk-toolbox": "0.0.1" });
    expect(result.pins).toEqual([]);
  });

  it("adds a workspace glob once", () => {
    const once = ensurePackageGlobs("packages:\n  - packages/*\n", ["apps/*"]);
    expect(once).toBe("packages:\n  - apps/*\n  - packages/*\n");
    expect(ensurePackageGlobs(once, ["apps/*"])).toBe(once);
  });

  it("wires cdk-toolbox into an application config and leaves a second pass unchanged", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-plugins-"));

    try {
      const { mkdir, writeFile } = await import("node:fs/promises");
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "vite.config.ts"), scaffoldViteConfigSource);
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "aws-ops", private: true }, null, 2)}\n`,
      );

      await wireSelectedPlugins(root, [CREATE_PLUGINS[0]], "0.0.17");
      const first = await snapshot(root);
      await wireSelectedPlugins(root, [CREATE_PLUGINS[0]], "0.0.17");
      expect(await snapshot(root)).toEqual(first);

      expect(first["vite.config.ts"]).toContain("defineWorkspaceConfig");
      expect(first["vite.config.ts"]).toContain('defaultTemplate: "@jaykingson"');
      expect(first["vite.config.ts"]).not.toContain("cdkToolbox");
      const applicationConfig = renderScopedConfig({
        helper: "defineApplicationConfig",
        plugins: [CREATE_PLUGINS[0]],
        workspace: false,
      });
      expect(first["apps/cdk-app/vite.config.ts"]).toBe(applicationConfig);
      expect(first["apps/cdk-account-setup/vite.config.ts"]).toBe(applicationConfig);
      expect(first["apps/cdk-toolbox/vite.config.ts"]).toBeUndefined();
      expect(JSON.parse(first["apps/cdk-app/package.json"])).toMatchObject({
        name: "cdk-app",
        devDependencies: {
          "@jaykingson/vite-plus-base": "0.0.17",
          "@jaykingson/cdk-toolbox": "0.0.2",
        },
      });
      expect(JSON.parse(first["apps/cdk-account-setup/package.json"])).toMatchObject({
        name: "cdk-account-setup",
        devDependencies: {
          "@jaykingson/vite-plus-base": "0.0.17",
          "@jaykingson/cdk-toolbox": "0.0.2",
        },
      });
      expect(JSON.parse(first["package.json"]).devDependencies).toEqual({
        "@jaykingson/vite-plus-base": "0.0.17",
      });
      expect(first["pnpm-workspace.yaml"]).toContain("apps/*");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("puts a workspace plugin on the root config and pins catalog versions", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-plugins-"));

    try {
      const { writeFile } = await import("node:fs/promises");
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "aws-ops", devDependencies: { vite: "catalog:" } }, null, 2)}\n`,
      );
      await writeFile(path.join(root, "pnpm-workspace.yaml"), "catalog:\n  vite: 1.0.0\n");
      await writeFile(path.join(root, "vite.config.ts"), scaffoldViteConfigSource);

      await wireSelectedPlugins(root, [workspacePlugin], "0.0.16");

      const config = await readFile(path.join(root, "vite.config.ts"), "utf8");
      expect(config).toContain('from "@example/repo-notes/bingo-blocks"');
      expect(config).toContain("plugins: [repoNotes()],");
      const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as {
        devDependencies: Record<string, string>;
      };
      expect(manifest.devDependencies.vite).toBe("catalog:");
      expect(manifest.devDependencies["@example/repo-notes"]).toBe("catalog:");
      expect(manifest.devDependencies["@jaykingson/vite-plus-base"]).toBe("catalog:");
      const yaml = await readFile(path.join(root, "pnpm-workspace.yaml"), "utf8");
      expect(yaml).toContain('"@example/repo-notes": 1.2.3');
      expect(yaml).toContain('"@jaykingson/vite-plus-base": 0.0.16');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

async function snapshot(root: string) {
  const files = [
    "package.json",
    "pnpm-workspace.yaml",
    "vite.config.ts",
    "apps/cdk-app/package.json",
    "apps/cdk-app/vite.config.ts",
    "apps/cdk-account-setup/package.json",
    "apps/cdk-account-setup/vite.config.ts",
  ];
  const result: Record<string, string> = {};
  for (const file of files) {
    result[file] = await readFile(path.join(root, file), "utf8");
  }
  return result;
}
