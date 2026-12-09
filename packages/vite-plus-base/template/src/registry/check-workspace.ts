import { access, readFile } from "node:fs/promises";
import path from "node:path";

import {
  checkRegistry,
  formatCheckPackagesReport,
  type PackageManifestState,
} from "../../../src/check-packages.ts";
import { registryDirectoryPath, type WorkspaceRegistry } from "../../../src/registry.ts";
import { listWorkspacePackageJsonPaths } from "../blocks/intake/listWorkspaceIntakePaths.ts";
import { loadWorkspaceRegistry } from "./load-registry.ts";

export async function checkWorkspacePackages(root: string): Promise<string[]> {
  const directory = path.resolve(root);
  const registry = await loadWorkspaceRegistry(directory);
  return checkWorkspacePackagesWithRegistry(directory, registry);
}

export async function checkWorkspacePackagesWithRegistry(
  root: string,
  registry: WorkspaceRegistry,
): Promise<string[]> {
  const workspacePackageDirs = (await listWorkspacePackageJsonPaths(root)).map((packageJsonPath) =>
    path.posix.dirname(packageJsonPath.replace(/\\/g, "/")),
  );

  const directories = new Set<string>(workspacePackageDirs);
  for (const name of Object.keys(registry.apps ?? {})) {
    directories.add(registryDirectoryPath("app", name));
  }
  for (const name of Object.keys(registry.packages ?? {})) {
    directories.add(registryDirectoryPath("package", name));
  }

  const existingDirectories = new Set<string>();
  const packages = new Map<string, PackageManifestState>();

  for (const directory of directories) {
    if (await exists(path.join(root, directory))) {
      existingDirectories.add(directory);
    }

    const manifest = await readManifest(path.join(root, directory, "package.json"));
    if (manifest) {
      packages.set(directory, { manifest });
    }
  }

  return checkRegistry({
    registry,
    workspacePackageDirs,
    existingDirectories,
    packages,
  });
}

export async function reportWorkspacePackages(root = process.cwd()): Promise<boolean> {
  const violations = await checkWorkspacePackages(root);
  if (violations.length === 0) {
    return true;
  }

  console.error(formatCheckPackagesReport(violations));
  return false;
}

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function readManifest(filePath: string): Promise<{ private?: boolean } | undefined> {
  try {
    const parsed = JSON.parse(await readFile(filePath, "utf8")) as { private?: unknown };
    return {
      private: parsed.private === true ? true : parsed.private === false ? false : undefined,
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}
