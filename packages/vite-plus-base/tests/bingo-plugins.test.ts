import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import { bingoOptions } from "../src/bingo-options.ts";
import { base, blockPackageJson } from "../src/bingo.ts";
import { defineApplicationConfig, defineLibraryConfig } from "../src/index.ts";
import { getPackageDependency } from "../template/src/data/packageData.ts";
import { mergePluginBlocks } from "../template/src/plugins/merge-plugins.ts";
import { runBingo } from "../template/src/plugins/run-bingo.ts";
import { runVitePlusBaseTemplate } from "../template/run.ts";

const repoPluginPath = fileURLToPath(new URL("./fixtures/repo-plugin.ts", import.meta.url));
const webPluginPath = fileURLToPath(new URL("./fixtures/web-plugin.ts", import.meta.url));
const foreignPluginPath = fileURLToPath(
  new URL("./fixtures/foreign-package-json.ts", import.meta.url),
);
const defineWorkspacePath = fileURLToPath(new URL("../src/index.ts", import.meta.url));

describe("bingo plugins", () => {
  it("stashes bingo off the Vite config", () => {
    const config = defineApplicationConfig({
      bingo: { plugins: [] },
    });

    expect(Object.keys(config)).not.toContain("bingo");
    expect((config as { [bingoOptions]?: { plugins: unknown[] } })[bingoOptions]).toEqual({
      plugins: [],
    });
    expect(defineLibraryConfig({}).pack).toBeDefined();
    expect(defineApplicationConfig({}).pack).toBeUndefined();
  });

  it("throws when two blocks declare different ranges for one dependency", () => {
    const earlier = base.createBlock({
      about: { name: "range-a" },
      produce() {
        return {
          extensions: [
            blockPackageJson({ properties: { devDependencies: { "shared-tool": "^1.0.0" } } }),
          ],
        };
      },
    });
    const later = base.createBlock({
      about: { name: "range-b" },
      produce() {
        return {
          extensions: [
            blockPackageJson({ properties: { devDependencies: { "shared-tool": "^2.0.0" } } }),
          ],
        };
      },
    });

    expect(() => mergePluginBlocks({ plugins: [earlier, later] })).toThrow(
      'Blocks "range-a" and "range-b" declare different ranges for "shared-tool": "^1.0.0" vs "^2.0.0".',
    );
  });

  it("merges a root plugin and a package plugin without writing across packages", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-bingo-"));

    try {
      await writeFixture(root);
      await runBingo(root, { skipScripts: true });

      expect(await readFile(path.join(root, "repo-note.txt"), "utf8")).toBe("later\n");
      expect(await readFile(path.join(root, "renovate.json"), "utf8")).toContain(
        "config:recommended",
      );
      await expect(readFile(path.join(root, "web-app.txt"), "utf8")).rejects.toThrow();
      await expect(readFile(path.join(root, "apps/web/repo-note.txt"), "utf8")).rejects.toThrow();
      await expect(readFile(path.join(root, "apps/web/renovate.json"), "utf8")).rejects.toThrow();
      await expect(readFile(path.join(root, "apps/web/web-extra.txt"), "utf8")).rejects.toThrow();
      await expect(readFile(path.join(root, "packages/lib/web-app.txt"), "utf8")).rejects.toThrow();

      expect(await readFile(path.join(root, "apps/web/web-app.txt"), "utf8")).toBe(
        "webapp files\n",
      );
      const webPackage = JSON.parse(
        await readFile(path.join(root, "apps/web/package.json"), "utf8"),
      ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
      expect(webPackage.dependencies?.["webapp-kit"]).toBe("catalog:");
      expect(webPackage.devDependencies?.["webapp-kit"]).toBeUndefined();
      expect(webPackage.devDependencies?.["web-extra"]).toBeUndefined();

      const rootPackage = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as {
        devDependencies?: Record<string, string>;
      };
      expect(rootPackage.devDependencies?.["repo-tool"]).toBe("^1.0.0");
      expect(rootPackage.devDependencies?.vite).toBe("catalog:");
      expect(rootPackage.devDependencies?.tsrs).toBe(getPackageDependency("tsrs"));
      expect(
        JSON.parse(await readFile(path.join(root, ".vscode/settings.json"), "utf8")),
      ).toMatchObject({
        "js/ts.tsdk.path": "./node_modules/tsrs/tsdk",
      });

      const manifest = JSON.parse(
        await readFile(path.join(root, ".vite-plus-base/manifest.json"), "utf8"),
      ) as {
        version: number;
        dependencies: Array<{
          name: string;
          package: string;
          plugin: string;
          block: string;
          status: string;
          range: string;
        }>;
      };
      expect(manifest.version).toBe(1);
      expect(manifest.dependencies.filter((entry) => entry.name === "repo-tool")).toEqual([
        {
          name: "repo-tool",
          range: "^1.0.0",
          level: "workspace",
          package: ".",
          plugin: "repo-plugin",
          block: "repo-note",
          status: "added",
        },
      ]);
      expect(manifest.dependencies.filter((entry) => entry.name === "webapp-kit")).toEqual([
        {
          name: "webapp-kit",
          range: "^2.0.0",
          level: "package",
          package: "apps/web",
          plugin: "web-plugin",
          block: "web-app",
          status: "repo-owned",
        },
      ]);
      expect(manifest.dependencies.filter((entry) => entry.name === "tsrs")).toEqual([
        {
          name: "tsrs",
          range: getPackageDependency("tsrs"),
          level: "workspace",
          package: ".",
          plugin: "@jaykingson/vite-plus-base",
          block: "typescript",
          status: "added",
        },
      ]);
      expect(manifest.dependencies.some((entry) => entry.name === "web-extra")).toBe(false);
      expect(manifest.dependencies.some((entry) => entry.package === "packages/lib")).toBe(false);

      const again = await readFile(path.join(root, ".vite-plus-base/manifest.json"), "utf8");
      await runBingo(root, { skipScripts: true });
      expect(await readFile(path.join(root, ".vite-plus-base/manifest.json"), "utf8")).toBe(again);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);

  it("passes packageOnly to a plugin's own Package JSON block", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-foreign-package-json-"));

    try {
      await mkdir(path.join(root, "apps/web"), { recursive: true });
      await writeFile(path.join(root, "pnpm-workspace.yaml"), "packages:\n  - apps/*\n");
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "fixture", private: true, type: "module" }, null, 2)}\n`,
      );
      await writeFile(
        path.join(root, "apps/web/package.json"),
        `${JSON.stringify({ name: "web", private: true, type: "module" }, null, 2)}\n`,
      );
      await writeFile(
        path.join(root, "vite.config.ts"),
        `import { defineWorkspaceConfig } from ${JSON.stringify(defineWorkspacePath)};

export default defineWorkspaceConfig({
  bingo: { blockPackageJson: { name: "fixture" } },
});
`,
      );
      await writeFile(
        path.join(root, "apps/web/vite.config.ts"),
        `import { defineApplicationConfig } from ${JSON.stringify(defineWorkspacePath)};
import { foreignPlugin } from ${JSON.stringify(foreignPluginPath)};

export default defineApplicationConfig({
  bingo: { plugins: [foreignPlugin()] },
});
`,
      );

      await runBingo(root, { skipScripts: true });

      await expect(
        readFile(path.join(root, "apps/web/pnpm-workspace.yaml"), "utf8"),
      ).rejects.toThrow();
      const webPackage = JSON.parse(
        await readFile(path.join(root, "apps/web/package.json"), "utf8"),
      ) as { devDependencies?: Record<string, string> };
      expect(webPackage.devDependencies?.["cdk-preflight"]).toBe("^1.20.19");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("drops the TypeScript and VS Code blocks when exclude names them", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-bingo-exclude-"));

    try {
      await writeFile(
        path.join(root, "package.json"),
        `${JSON.stringify({ name: "fixture", private: true }, null, 2)}\n`,
      );
      await writeFile(
        path.join(root, "vite.config.ts"),
        `import { defineWorkspaceConfig } from ${JSON.stringify(defineWorkspacePath)};

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "fixture" },
    exclude: ["TypeScript", "VS Code"],
  },
});
`,
      );

      await runBingo(root, { skipScripts: true });

      const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as {
        devDependencies?: Record<string, string>;
      };
      expect(pkg.devDependencies?.tsrs).toBeUndefined();
      expect(pkg.devDependencies?.["@types/node"]).toBeUndefined();
      await expect(readFile(path.join(root, ".vscode/settings.json"), "utf8")).rejects.toThrow();

      const manifest = JSON.parse(
        await readFile(path.join(root, ".vite-plus-base/manifest.json"), "utf8"),
      ) as { dependencies: Array<{ block: string; name: string }> };
      expect(manifest.dependencies.some((entry) => entry.name === "tsrs")).toBe(false);
      expect(manifest.dependencies.some((entry) => entry.block === "typescript")).toBe(false);
      expect(manifest.dependencies.some((entry) => entry.block === "vs-code")).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 60_000);
});

it("runs setup and transition through the same composed preset and writes the manifest", async () => {
  const setupRoot = await mkdtemp(path.join(tmpdir(), "vite-plus-base-create-setup-"));
  const transitionRoot = await mkdtemp(path.join(tmpdir(), "vite-plus-base-create-transition-"));

  try {
    await writePluginRoot(setupRoot);
    await writePluginRoot(transitionRoot);

    expect(
      await runVitePlusBaseTemplate([
        "--mode",
        "setup",
        "--directory",
        setupRoot,
        "--skip-scripts",
      ]),
    ).toBe(0);
    expect(
      await runVitePlusBaseTemplate([
        "--mode",
        "transition",
        "--directory",
        transitionRoot,
        "--skip-scripts",
      ]),
    ).toBe(0);

    expect(await readFile(path.join(setupRoot, "repo-note.txt"), "utf8")).toBe("later\n");
    expect(await readFile(path.join(transitionRoot, "repo-note.txt"), "utf8")).toBe("later\n");
    expect(await readFile(path.join(setupRoot, ".dependency-cruiser.cjs"), "utf8")).toContain(
      "dependency-cruiser/configs/recommended",
    );
    await expect(
      readFile(path.join(transitionRoot, ".dependency-cruiser.cjs"), "utf8"),
    ).rejects.toThrow();

    for (const root of [setupRoot, transitionRoot]) {
      const manifest = JSON.parse(
        await readFile(path.join(root, ".vite-plus-base/manifest.json"), "utf8"),
      ) as {
        version: number;
        dependencies: Array<{ name: string; plugin: string; status: string }>;
      };
      expect(manifest.version).toBe(1);
      expect(manifest.dependencies).toContainEqual(
        expect.objectContaining({
          name: "repo-tool",
          plugin: "repo-plugin",
          status: "added",
        }),
      );
      expect(manifest.dependencies).toContainEqual(
        expect.objectContaining({
          name: "tsrs",
          plugin: "@jaykingson/vite-plus-base",
        }),
      );
    }
  } finally {
    await rm(setupRoot, { recursive: true, force: true });
    await rm(transitionRoot, { recursive: true, force: true });
  }
}, 120_000);

async function writePluginRoot(root: string): Promise<void> {
  await writeFile(
    path.join(root, "package.json"),
    `${JSON.stringify({ name: "fixture", private: true }, null, 2)}\n`,
  );
  await writeFile(
    path.join(root, "vite.config.ts"),
    `import { defineWorkspaceConfig } from ${JSON.stringify(defineWorkspacePath)};
import { repoPlugin } from ${JSON.stringify(repoPluginPath)};

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "fixture" },
    plugins: [repoPlugin()],
  },
});
`,
  );
}

async function writeFixture(root: string): Promise<void> {
  await mkdir(path.join(root, "apps/web"), { recursive: true });
  await mkdir(path.join(root, "packages/lib"), { recursive: true });
  await writeFile(
    path.join(root, "pnpm-workspace.yaml"),
    "packages:\n  - apps/*\n  - packages/*\n",
  );
  await writeFile(
    path.join(root, "package.json"),
    `${JSON.stringify({ name: "fixture", private: true, devDependencies: { vite: "catalog:" } }, null, 2)}\n`,
  );
  await writeFile(
    path.join(root, "apps/web/package.json"),
    `${JSON.stringify({ name: "web", dependencies: { "webapp-kit": "catalog:" } }, null, 2)}\n`,
  );
  await writeFile(
    path.join(root, "packages/lib/package.json"),
    `${JSON.stringify({ name: "lib" }, null, 2)}\n`,
  );
  await writeFile(
    path.join(root, "vite.config.ts"),
    `import { defineWorkspaceConfig } from ${JSON.stringify(defineWorkspacePath)};
import { repoPlugin } from ${JSON.stringify(repoPluginPath)};

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "fixture" },
    plugins: [repoPlugin()],
  },
});
`,
  );
  await writeFile(
    path.join(root, "apps/web/vite.config.ts"),
    `import { defineApplicationConfig } from ${JSON.stringify(defineWorkspacePath)};
import { blockWebExtra, webPlugin } from ${JSON.stringify(webPluginPath)};

export default defineApplicationConfig({
  bingo: {
    plugins: [webPlugin()],
    exclude: [blockWebExtra],
  },
});
`,
  );
  await writeFile(
    path.join(root, "packages/lib/vite.config.ts"),
    `import { defineLibraryConfig } from ${JSON.stringify(defineWorkspacePath)};

export default defineLibraryConfig({});
`,
  );
}
