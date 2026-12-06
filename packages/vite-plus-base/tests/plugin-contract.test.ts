import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import { definePlugin } from "../src/plugin.ts";
import { assertPluginContract, PluginContractError } from "../src/testing.ts";
import { scaffoldViteConfigSource } from "../template/src/blocks/blockScaffoldViteConfig.ts";
import {
  loadCreatePluginChoices,
  readCreatePluginChoices,
} from "../template/src/plugins/create-manifest.ts";
import { loadPluginPackage } from "../template/src/plugins/load-plugin.ts";
import { resolvePluginOptionValues } from "../template/src/plugins/plugin-options.ts";
import { runBingo } from "../template/src/plugins/run-bingo.ts";
import {
  parsePackageNames,
  reducePluginSelection,
  selectPluginPackageNames,
} from "../template/src/plugins/select-plugins.ts";
import {
  renderScopedConfig,
  wireSelectedPlugins,
  withDevDependencies,
} from "../template/src/plugins/wire-plugins.ts";
import { readInvocation } from "../template/run.ts";

const exampleToolboxRoot = fileURLToPath(new URL("./fixtures/example-toolbox", import.meta.url));
const unsupportedRoot = fileURLToPath(new URL("./fixtures/unsupported-api", import.meta.url));

const exampleChoice = {
  name: "@example/example-toolbox",
  description: "Example toolbox blocks for one application package.",
};

describe("plugin package contract", () => {
  it("loads the fixture through the vite-plus-base subpath export", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-plugin-"));
    try {
      await linkPackage(root, "@example/example-toolbox", exampleToolboxRoot);
      const plugin = await loadPluginPackage("@example/example-toolbox", root);
      expect(plugin).toMatchObject({
        apiVersion: 1,
        id: "example-toolbox",
        packageName: "@example/example-toolbox",
        version: "0.0.0",
        directories: ["apps/example-app"],
      });
      expect(plugin.options?.owner).toEqual({
        type: "string",
        message: "Package owner",
        default: "ada",
      });
      await expect(
        assertPluginContract(plugin, { packageRoot: exampleToolboxRoot }),
      ).resolves.toMatchObject({ id: "example-toolbox" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects an unsupported apiVersion", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-plugin-"));
    try {
      await linkPackage(root, "@example/unsupported-api", unsupportedRoot);
      await expect(loadPluginPackage("@example/unsupported-api", root)).rejects.toThrow(
        /apiVersion 99.*supports apiVersion 1/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }

    expect(() =>
      definePlugin({
        apiVersion: 99,
        id: "unsupported-api",
        description: "nope",
        blocks: [],
        preset: { blocks: [] },
      }),
    ).toThrow(/supports apiVersion 1/);
  });

  it("defaults directories to the plugin id and rejects writes outside them", async () => {
    const inside = definePlugin({
      apiVersion: 1,
      id: "example-toolbox",
      description: "Defaults to one directory named after the id.",
      blocks: [
        {
          about: { name: "Notes" },
          produce() {
            return { files: { "example-toolbox/NOTES.md": "notes\n" } };
          },
        },
      ],
      preset: { about: { name: "@example/example-toolbox" }, blocks: [] },
    });
    expect(inside.directories).toEqual(["example-toolbox"]);
    await expect(assertPluginContract(inside)).resolves.toMatchObject({ id: "example-toolbox" });

    const outside = {
      ...inside,
      blocks: [
        {
          about: { name: "Escape" },
          produce() {
            return { files: { "../outside.txt": "nope\n", "apps/other/NOTES.md": "nope\n" } };
          },
        },
      ],
    };
    await expect(assertPluginContract(outside)).rejects.toBeInstanceOf(PluginContractError);
    await expect(assertPluginContract(outside)).rejects.toThrow(/outside directories/);
  });

  it("resolves --<id>.<option> and falls back to the default", async () => {
    const plugin = definePlugin({
      apiVersion: 1,
      id: "example-toolbox",
      description: "Options.",
      blocks: [],
      options: {
        owner: { type: "string", message: "Package owner", default: "ada" },
      },
      preset(options) {
        return { about: { name: options.owner }, blocks: [] };
      },
    });
    expect(plugin.preset({ owner: "grace" }).about).toEqual({ name: "grace" });

    expect(
      readInvocation(["--plugins", "@example/example-toolbox", "--example-toolbox.owner", "grace"]),
    ).toMatchObject({
      pluginPackages: ["@example/example-toolbox"],
      pluginOptionFlags: { "example-toolbox": { owner: "grace" } },
      pluginsSpecified: true,
    });
    expect(
      readInvocation(["--example-toolbox.owner=grace", "--plugins=@example/example-toolbox"]),
    ).toMatchObject({
      pluginOptionFlags: { "example-toolbox": { owner: "grace" } },
    });

    await expect(
      resolvePluginOptionValues({
        flags: { "example-toolbox": { owner: "grace" } },
        plugins: [plugin],
        tty: false,
      }),
    ).resolves.toEqual({ "example-toolbox": { owner: "grace" } });
    await expect(
      resolvePluginOptionValues({ flags: {}, plugins: [plugin], tty: false }),
    ).resolves.toEqual({ "example-toolbox": { owner: "ada" } });
    await expect(
      resolvePluginOptionValues({
        flags: { "example-toolbox": { missing: "x" } },
        plugins: [plugin],
        tty: false,
      }),
    ).rejects.toThrow(/has no option "missing"/);
  });

  it("derives the release-age exclude list from configured plugin imports", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-age-"));
    try {
      await linkPackage(root, "@example/example-toolbox", exampleToolboxRoot);
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "fixture", private: true }, null, 2)}\n`,
      );
      await writeFile(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");
      await mkdir(path.join(root, "apps/example-app"), { recursive: true });
      await writeFile(
        path.join(root, "apps/example-app/package.json"),
        `${JSON.stringify({ name: "example-app", private: true }, null, 2)}\n`,
      );
      await writeFile(
        path.join(root, "apps/example-app/vite.config.ts"),
        `import exampleToolbox from "@example/example-toolbox/vite-plus-base";\nexport default { plugin: exampleToolbox };\n`,
      );

      await runBingo(root, { skipScripts: true });

      const yaml = await readFile(path.join(root, "pnpm-workspace.yaml"), "utf8");
      expect(yaml).toContain("  - '@jaykingson/vite-plus-base'\n");
      expect(yaml).toContain("  - '@example/example-toolbox'\n");
      expect(yaml).not.toMatch(/cdk/);
      const renovate = JSON.parse(
        (await readFile(path.join(root, "renovate.json"), "utf8"))
          .split("\n")
          .filter((line) => !/^\s*\/\//.test(line))
          .join("\n"),
      ) as {
        packageRules: Array<{ matchPackageNames?: string[] }>;
      };
      expect(renovate.packageRules[0]?.matchPackageNames).toEqual([
        "@jaykingson/vite-plus-base",
        "@example/example-toolbox",
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("plugin selection", () => {
  it("parses package names and keeps --no-plugins", () => {
    expect(readInvocation(["--plugins", "@example/example-toolbox"])).toMatchObject({
      pluginPackages: ["@example/example-toolbox"],
      pluginsSpecified: true,
    });
    expect(
      readInvocation(["--plugins=@example/example-toolbox,@example/example-toolbox"]),
    ).toMatchObject({
      pluginPackages: ["@example/example-toolbox"],
    });
    expect(readInvocation(["--no-plugins"])).toMatchObject({
      noPlugins: true,
      pluginsSpecified: true,
    });
    expect(readInvocation([])).toMatchObject({ pluginsSpecified: false });
    expect(() => readInvocation(["--plugins", "@example/example-toolbox", "--no-plugins"])).toThrow(
      /either --plugins or --no-plugins/,
    );
    expect(parsePackageNames(" @example/example-toolbox, @example/other ")).toEqual([
      "@example/example-toolbox",
      "@example/other",
    ]);
  });

  it("uses the create catalog, and free text when the catalog is empty", async () => {
    const ask = async () => {
      throw new Error("prompted");
    };
    await expect(
      selectPluginPackageNames({
        choices: [exampleChoice],
        explicit: true,
        packageNames: ["@example/example-toolbox"],
        tty: true,
        ask,
      }),
    ).resolves.toEqual(["@example/example-toolbox"]);
    await expect(
      selectPluginPackageNames({ choices: [exampleChoice], explicit: false, tty: false, ask }),
    ).resolves.toEqual([]);
    await expect(
      selectPluginPackageNames({
        choices: [exampleChoice],
        explicit: false,
        tty: true,
        ask: async () => ["@example/example-toolbox"],
      }),
    ).resolves.toEqual(["@example/example-toolbox"]);
    await expect(
      selectPluginPackageNames({
        choices: [],
        explicit: false,
        tty: true,
        askFreeText: async () => "@example/example-toolbox, @example/other",
      }),
    ).resolves.toEqual(["@example/example-toolbox", "@example/other"]);

    expect(
      readCreatePluginChoices({
        createConfig: { plugins: [exampleChoice] },
      }),
    ).toEqual([exampleChoice]);
    const catalog = JSON.parse(
      readFileSync(new URL("../../create/package.json", import.meta.url), "utf8"),
    ) as { createConfig?: { plugins?: Array<{ name: string; description: string }> } };
    const choices = await loadCreatePluginChoices();
    expect(choices).toEqual(catalog.createConfig?.plugins);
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
  });
});

describe("wire selected plugins", () => {
  const plugin = {
    ...definePlugin({
      apiVersion: 1,
      id: "example-toolbox",
      description: "Example toolbox blocks for one application package.",
      directories: ["apps/example-app", "apps/example-setup"],
      options: {
        owner: { type: "string", message: "Package owner", default: "ada" },
      },
      blocks: [],
      preset(options) {
        return { about: { name: options.owner }, blocks: [] };
      },
    }),
    packageName: "@example/example-toolbox",
    version: "0.0.0",
  };

  it("wires each declared directory and leaves a second pass unchanged", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-plugins-"));
    try {
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "vite.config.ts"), scaffoldViteConfigSource);
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "ops", private: true }, null, 2)}\n`,
      );
      const values = { "example-toolbox": { owner: "ada" } };
      await wireSelectedPlugins(root, [plugin], values, "0.0.19");
      const first = await snapshot(root);
      await wireSelectedPlugins(root, [plugin], values, "0.0.19");
      expect(await snapshot(root)).toEqual(first);
      expect(first["vite.config.ts"]).toContain("defineWorkspaceConfig");
      expect(first["vite.config.ts"]).not.toContain("example-toolbox");
      expect(first["apps/example-app/vite.config.ts"]).toBe(
        renderScopedConfig({
          helper: "defineApplicationConfig",
          optionValues: values,
          plugins: [plugin],
          workspace: false,
        }),
      );
      expect(first["apps/example-app/vite.config.ts"]).toContain(
        'from "@example/example-toolbox/vite-plus-base"',
      );
      expect(first["apps/example-app/vite.config.ts"]).toContain(
        'exampleToolbox.preset({ owner: "ada" })',
      );
      expect(JSON.parse(first["apps/example-setup/package.json"]).devDependencies).toEqual({
        "@jaykingson/vite-plus-base": "0.0.19",
        "@example/example-toolbox": "0.0.0",
      });
      expect(first["pnpm-workspace.yaml"]).toContain("apps/*");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("puts a workspace directory on the root config and pins catalog versions", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-plugins-"));
    const workspacePlugin = {
      ...definePlugin({
        apiVersion: 1,
        id: "example-toolbox",
        description: "Workspace notes.",
        directories: ["."],
        blocks: [],
        preset: { about: { name: "@example/example-toolbox" }, blocks: [] },
      }),
      packageName: "@example/example-toolbox",
      version: "1.2.3",
    };
    try {
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "ops", devDependencies: { vite: "catalog:" } }, null, 2)}\n`,
      );
      await writeFile(path.join(root, "pnpm-workspace.yaml"), "catalog:\n  vite: 1.0.0\n");
      await writeFile(path.join(root, "vite.config.ts"), scaffoldViteConfigSource);
      await wireSelectedPlugins(root, [workspacePlugin], {}, "0.0.19");
      const config = await readFile(path.join(root, "vite.config.ts"), "utf8");
      expect(config).toContain('from "@example/example-toolbox/vite-plus-base"');
      expect(config).toContain("plugins: [exampleToolbox.preset],");
      const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as {
        devDependencies: Record<string, string>;
      };
      expect(manifest.devDependencies["@example/example-toolbox"]).toBe("catalog:");
      expect(manifest.devDependencies["@jaykingson/vite-plus-base"]).toBe("catalog:");
      const yaml = await readFile(path.join(root, "pnpm-workspace.yaml"), "utf8");
      expect(yaml).toContain('"@example/example-toolbox": 1.2.3');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("writes a version range when the workspace has no catalog", () => {
    const result = withDevDependencies({}, { "@example/example-toolbox": "0.0.0" }, false);
    expect(result.packageJson.devDependencies).toEqual({
      "@example/example-toolbox": "0.0.0",
    });
    expect(result.pins).toEqual([]);
  });
});

async function linkPackage(root: string, packageName: string, target: string) {
  const destination = path.join(root, "node_modules", packageName);
  await mkdir(path.dirname(destination), { recursive: true });
  await symlink(target, destination, "dir");
}

async function snapshot(root: string) {
  const files = [
    "package.json",
    "pnpm-workspace.yaml",
    "vite.config.ts",
    "apps/example-app/package.json",
    "apps/example-app/vite.config.ts",
    "apps/example-setup/package.json",
    "apps/example-setup/vite.config.ts",
  ];
  const result: Record<string, string> = {};
  for (const file of files) {
    result[file] = await readFile(path.join(root, file), "utf8");
  }
  return result;
}
