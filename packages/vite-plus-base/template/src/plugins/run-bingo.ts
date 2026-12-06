import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { createSystemContext, runCreation } from "bingo";
import { producePreset } from "bingo-stratum";

import { readStashedBingo, type StashedBingo } from "../../../src/bingo-options.ts";
import type { BingoBlock, BingoPlugin } from "../../../src/workspace-config.ts";
import { base } from "../base.ts";
import { blockPackageJson } from "../blocks/blockPackageJson/blockPackageJson.ts";
import { intakeForTransition } from "../blocks/intake/intakeForTransition.ts";
import { listWorkspacePackageJsonPaths } from "../blocks/intake/listWorkspaceIntakePaths.ts";
import { pluginPackageNamesFromSource } from "../../../src/plugin.ts";
import { presetDefault } from "../presets/default.ts";
import {
  declaredDependencyRanges,
  listBaseBlocks,
  mergePluginBlocks,
  type ListedBlock,
} from "./merge-plugins.ts";

export type BingoRunMode = "setup" | "transition";

export type RunBingoOptions = {
  /**
   * Setup writes first-time files. Transition re-applies the preset.
   * `vp run bingo` uses transition.
   */
  mode?: BingoRunMode;
  /** Skip `vp install` and other block scripts. The CLI runs them. */
  skipScripts?: boolean;
};

type ManifestDependency = {
  name: string;
  range: string;
  level: "workspace" | "package";
  package: string;
  plugin: string;
  block: string;
  status: "added" | "repo-owned";
};

type Scope = {
  level: "workspace" | "package";
  packagePath: string;
  directory: string;
  plugins?: BingoPlugin;
  exclude?: StashedBingo["exclude"];
  includeBase: boolean;
};

export async function runBingo(
  directory = process.cwd(),
  options: RunBingoOptions = {},
): Promise<void> {
  const root = path.resolve(directory);
  const pluginPackages = await collectConfiguredPluginPackages(root);
  const rootBingo = await loadBingoConfig(path.join(root, "vite.config.ts"));
  const scopes: Scope[] = [
    {
      level: "workspace",
      packagePath: ".",
      directory: root,
      plugins: rootBingo?.plugins,
      exclude: rootBingo?.exclude,
      includeBase: true,
    },
  ];

  for (const packageJsonPath of await listWorkspacePackageJsonPaths(root)) {
    const packagePath = path.posix.dirname(packageJsonPath.replace(/\\/g, "/"));
    const packageDirectory = path.join(root, packagePath);
    const packageBingo = await loadBingoConfig(path.join(packageDirectory, "vite.config.ts"));
    if (!packageBingo?.plugins && !packageBingo?.exclude) {
      continue;
    }

    scopes.push({
      level: "package",
      packagePath,
      directory: packageDirectory,
      plugins: packageBingo.plugins,
      exclude: packageBingo.exclude,
      includeBase: false,
    });
  }

  const planned = scopes.map((scope) => ({
    scope,
    blocks: mergePluginBlocks({
      base: scope.includeBase ? listBaseBlocks(presetDefault.blocks as BingoBlock[]) : [],
      plugins: scope.plugins,
      exclude: scope.exclude,
    }),
  }));

  const previous = await readManifest(root);
  const manifest: ManifestDependency[] = [];

  for (const { scope, blocks } of planned) {
    const existing = await readPackageJson(scope.directory);
    manifest.push(...manifestEntries(scope, blocks, existing, previous));
    await produceScope(
      scope,
      blocks,
      options.mode ?? "transition",
      options.skipScripts === true,
      pluginPackages,
    );
  }

  manifest.sort(compareManifest);
  const manifestPath = path.join(root, ".vite-plus-base", "manifest.json");
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(
    manifestPath,
    `${JSON.stringify({ version: 1, dependencies: manifest }, null, 2)}\n`,
  );
}

async function produceScope(
  scope: Scope,
  blocks: ListedBlock[],
  mode: BingoRunMode,
  skipScripts: boolean,
  pluginPackages: readonly string[],
): Promise<void> {
  const files = await intakeForTransition(scope.directory);
  if (!base.prepare) {
    throw new Error("vite-plus-base bingo base has no prepare().");
  }
  const prepared = base.prepare({
    files: files as never,
    log: () => undefined,
    options: { directory: scope.directory, pluginPackages } as never,
    take: () => {
      throw new Error("vp run bingo does not prompt.");
    },
  });
  const preset = base.createPreset({
    about: { name: scope.includeBase ? "Bingo run" : "Package bingo" },
    blocks: blocks.map((entry) => entry.block) as never,
  });
  const creation = producePreset(preset, {
    files: files as never,
    mode,
    offline: true,
    options: prepared as never,
    // A plugin's blockPackageJson is a different function from the one this
    // package bundles (it imports `@jaykingson/vite-plus-base/bingo`). Stratum
    // matches extensions by that function, so packageOnly has to target the
    // block that is actually in the preset. Otherwise the full block writes a
    // nested pnpm-workspace.yaml into the package.
    refinements: scope.includeBase
      ? undefined
      : {
          extensions: [packageOnlyExtension(blocks)],
        },
  });
  const system = createSystemContext({ directory: scope.directory, offline: true });
  await runCreation(creation, {
    offline: true,
    skips: { requests: true, scripts: skipScripts },
    system,
  });
}

function packageOnlyExtension(blocks: ListedBlock[]): ReturnType<typeof blockPackageJson> {
  const block = blocks.find(
    (entry) => slug(entry.block.about?.name ?? "") === "package-json",
  )?.block;
  if (typeof block === "function") {
    const extension = (
      block as (props: { properties: { packageOnly: true } }) => {
        block?: unknown;
        props?: unknown;
      }
    )({
      properties: { packageOnly: true },
    });
    if (extension && typeof extension === "object" && extension.block && extension.props) {
      return extension as ReturnType<typeof blockPackageJson>;
    }
  }

  return blockPackageJson({ properties: { packageOnly: true } });
}

function manifestEntries(
  scope: Scope,
  blocks: ListedBlock[],
  existing: Record<string, unknown>,
  previous: ManifestDependency[],
): ManifestDependency[] {
  const dependencies = {
    ...(existing.dependencies as Record<string, string> | undefined),
    ...(existing.devDependencies as Record<string, string> | undefined),
  };
  const entries: ManifestDependency[] = [];

  for (const listed of blocks) {
    const block = listed.block.about?.name ? slug(listed.block.about.name) : "block";
    for (const [name, range] of Object.entries(declaredDependencyRanges(listed.block))) {
      const current = dependencies[name];
      const keptAdded = previous.some(
        (entry) =>
          entry.status === "added" &&
          entry.name === name &&
          entry.package === scope.packagePath &&
          entry.plugin === listed.plugin &&
          entry.block === block &&
          current === range,
      );
      entries.push({
        name,
        range,
        level: scope.level,
        package: scope.packagePath,
        plugin: listed.plugin,
        block,
        status: current === undefined || keptAdded ? "added" : "repo-owned",
      });
    }
  }

  return entries;
}

/**
 * Plugin packages configured in this repo: every `<package>/vite-plus-base`
 * import in the root config and in workspace package configs.
 */
export async function collectConfiguredPluginPackages(root: string): Promise<string[]> {
  const sources: string[] = [];
  const rootSource = await readOptional(path.join(root, "vite.config.ts"));
  if (rootSource) {
    sources.push(rootSource);
  }

  for (const packageJsonPath of await listWorkspacePackageJsonPaths(root)) {
    const packageDirectory = path.dirname(path.join(root, packageJsonPath));
    const source = await readOptional(path.join(packageDirectory, "vite.config.ts"));
    if (source) {
      sources.push(source);
    }
  }

  return pluginPackageNamesFromSource(sources.join("\n"));
}

async function readOptional(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

async function readManifest(directory: string): Promise<ManifestDependency[]> {
  try {
    const parsed = JSON.parse(
      await readFile(path.join(directory, ".vite-plus-base", "manifest.json"), "utf8"),
    ) as { dependencies?: ManifestDependency[] };
    return parsed.dependencies ?? [];
  } catch {
    return [];
  }
}

function compareManifest(left: ManifestDependency, right: ManifestDependency): number {
  return (
    left.package.localeCompare(right.package) ||
    left.name.localeCompare(right.name) ||
    left.plugin.localeCompare(right.plugin) ||
    left.block.localeCompare(right.block)
  );
}

function slug(name: string): string {
  const value = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return value || "block";
}

async function readPackageJson(directory: string): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")) as Record<
      string,
      unknown
    >;
  } catch {
    return {};
  }
}

/**
 * Import the config in this process. Vite's bundle loader would copy
 * `blockPackageJson`, and Stratum then drops extensions aimed at the copy.
 */
async function loadBingoConfig(configFile: string): Promise<StashedBingo | undefined> {
  try {
    await access(configFile);
  } catch {
    return undefined;
  }

  let imported: { default?: unknown };
  try {
    imported = (await import(pathToFileURL(configFile).href)) as { default?: unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to load ${configFile}: ${message}`);
  }

  const exported = imported.default;
  const resolved =
    typeof exported === "function"
      ? await exported({ command: "serve", mode: "development" })
      : exported;

  if (!resolved || typeof resolved !== "object") {
    throw new Error(`Config must export an object: ${configFile}`);
  }

  return readStashedBingo(resolved);
}
