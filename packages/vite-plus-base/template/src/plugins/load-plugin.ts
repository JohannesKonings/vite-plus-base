import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  assertVitePlusBasePlugin,
  VITE_PLUS_BASE_PLUGIN_SUBPATH,
  type VitePlusBasePlugin,
} from "../../../src/plugin.ts";

export type ResolvedPlugin = VitePlusBasePlugin & {
  packageName: string;
  version: string;
};

export function pluginSpecifier(packageName: string): string {
  return `${packageName}/${VITE_PLUS_BASE_PLUGIN_SUBPATH}`;
}

export function canResolvePlugin(packageName: string, fromDirectory: string): boolean {
  try {
    resolver(fromDirectory).resolve(pluginSpecifier(packageName));
    return true;
  } catch {
    return false;
  }
}

export async function loadPluginPackage(
  packageName: string,
  fromDirectory: string,
): Promise<ResolvedPlugin> {
  const specifier = pluginSpecifier(packageName);
  let resolved: string;
  try {
    resolved = resolver(fromDirectory).resolve(specifier);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not load plugin ${packageName}. Expected a default export at ${specifier}, with ${"@jaykingson/vite-plus-base"} as a peer dependency. ${message}`,
    );
  }

  let imported: { default?: unknown };
  try {
    imported = (await import(pathToFileURL(resolved).href)) as { default?: unknown };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to import ${specifier}: ${message}`);
  }

  if (imported.default === undefined) {
    throw new Error(`${specifier} must default-export the object returned by definePlugin().`);
  }

  const plugin = assertVitePlusBasePlugin(imported.default, packageName);
  return {
    ...plugin,
    packageName,
    version: await readPluginVersion(resolved, packageName),
  };
}

function resolver(fromDirectory: string) {
  return createRequire(path.join(path.resolve(fromDirectory), "package.json"));
}

async function readPluginVersion(resolvedEntry: string, packageName: string): Promise<string> {
  let directory = path.dirname(resolvedEntry);
  const root = path.parse(directory).root;

  while (true) {
    const manifestPath = path.join(directory, "package.json");
    try {
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
        name?: string;
        version?: string;
      };
      if (manifest.name === packageName) {
        if (!manifest.version) {
          throw new Error(`Plugin ${packageName} package.json has no version.`);
        }
        return manifest.version;
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
        throw error;
      }
    }

    if (directory === root) {
      break;
    }

    directory = path.dirname(directory);
  }

  throw new Error(`Could not find package.json for plugin ${packageName}.`);
}
