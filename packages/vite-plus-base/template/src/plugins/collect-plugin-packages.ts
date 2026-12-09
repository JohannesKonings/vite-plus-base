import { readFile } from "node:fs/promises";
import path from "node:path";

import { pluginPackageNamesFromSource } from "../../../src/plugin.ts";
import { listWorkspacePackageJsonPaths } from "../blocks/intake/listWorkspaceIntakePaths.ts";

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
