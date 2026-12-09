import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { readStashedBingo, type StashedBingo } from "../../../src/bingo-options.ts";
import {
  mergeWorkspaceRegistries,
  parseWorkspaceRegistrySource,
  readStashedRegistry,
  registryFromPlugin,
  type WorkspaceRegistry,
} from "../../../src/registry.ts";
import { collectConfiguredPluginPackages } from "../plugins/collect-plugin-packages.ts";
import { loadPluginPackage } from "../plugins/load-plugin.ts";

export async function loadViteConfig(configFile: string): Promise<object | undefined> {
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
      ? await (exported as (env: { command: string; mode: string }) => unknown)({
          command: "serve",
          mode: "development",
        })
      : exported;

  if (!resolved || typeof resolved !== "object") {
    throw new Error(`Config must export an object: ${configFile}`);
  }

  return resolved;
}

export async function readBingoFromConfig(configFile: string): Promise<StashedBingo | undefined> {
  const resolved = await loadViteConfig(configFile);
  return resolved ? readStashedBingo(resolved) : undefined;
}

/**
 * Plugin registries in package-name order, then the root registry.
 * The root entry wins when a folder name is declared twice.
 */
export async function loadWorkspaceRegistry(
  root: string,
  rootConfig?: object,
): Promise<WorkspaceRegistry> {
  const resolved = rootConfig ?? (await loadViteConfig(path.join(root, "vite.config.ts")));
  let rootRegistry: WorkspaceRegistry = {};
  if (resolved) {
    rootRegistry = readStashedRegistry(resolved) ?? {};
    if (rootRegistry.apps === undefined && rootRegistry.packages === undefined) {
      try {
        const source = await readFile(path.join(root, "vite.config.ts"), "utf8");
        rootRegistry = parseWorkspaceRegistrySource(source);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }
    }
  }

  const plugins = [];
  for (const packageName of await collectConfiguredPluginPackages(root)) {
    plugins.push(await loadPluginPackage(packageName, root));
  }

  plugins.sort((left, right) => left.packageName.localeCompare(right.packageName));

  return mergeWorkspaceRegistries([
    ...plugins.map((plugin) => registryFromPlugin(plugin)),
    rootRegistry,
  ]);
}
