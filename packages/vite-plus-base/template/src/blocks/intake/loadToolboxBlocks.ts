import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { toolboxOwner } from "../blockPackageJson/manifest.ts";

export type ToolboxBlock = {
  about?: { name?: string };
};

export type LoadedToolboxBlock = {
  packageName: string;
  owner: string;
  block: ToolboxBlock;
};

type LoadModule = (href: string) => Promise<unknown>;

const BLOCKS_SUBPATH = /^\.\/[A-Za-z0-9._\-/]+$/;

export async function loadToolboxBlocks(options: {
  directory: string;
  files: Record<string, unknown>;
  loadModule?: LoadModule;
}): Promise<LoadedToolboxBlock[]> {
  const declared = collectDeclaredPackages(options.files);
  const packageNames = [...declared.keys()].sort((left, right) => left.localeCompare(right));
  const loaded: LoadedToolboxBlock[] = [];

  for (const packageName of packageNames) {
    const packageJsonPath = resolveInstalledPackageJson(
      options.directory,
      declared.get(packageName) ?? [],
      packageName,
    );

    if (!packageJsonPath) {
      continue;
    }

    const manifest = readPackageJson(packageJsonPath, packageName);
    const subpath = vitePlusBaseBlocksSubpath(manifest, packageName);
    if (!subpath) {
      continue;
    }

    const specifier = blocksSpecifier(packageName, subpath);
    const resolved = resolveBlocksEntry(packageJsonPath, packageName, specifier);
    const href = pathToFileURL(resolved).href;
    const loadModule = options.loadModule ?? ((url: string) => import(url));
    const module = await loadBlocksModule(loadModule, packageName, specifier, href);
    const blocks = blocksExport(module, packageName, specifier);
    const seenSlugs = new Map<string, number>();

    blocks.forEach((block, index) => {
      if (typeof block !== "function") {
        throw new Error(
          `Failed to load vite-plus-base blocks from "${packageName}" (${specifier}): blocks[${index}] is not a block.`,
        );
      }

      const name = blockAboutName(block) ?? "block";
      const slug = toolboxOwner(packageName, name).slice(packageName.length + 1);
      const count = (seenSlugs.get(slug) ?? 0) + 1;
      seenSlugs.set(slug, count);
      const owner = count === 1 ? `${packageName}:${slug}` : `${packageName}:${slug}-${count}`;

      loaded.push({
        packageName,
        owner,
        block: block as ToolboxBlock,
      });
    });
  }

  return loaded;
}

function collectDeclaredPackages(files: Record<string, unknown>): Map<string, string[]> {
  const declared = new Map<string, string[]>();

  for (const packageJsonPath of walkPackageJsonPaths(files)) {
    const manifest = parseManifest(packageJsonContents(files, packageJsonPath));
    if (!manifest) {
      continue;
    }

    const fromDirectory = path.posix.dirname(packageJsonPath);
    for (const name of dependencyNames(manifest)) {
      const from = declared.get(name) ?? [];
      from.push(fromDirectory === "." ? "" : fromDirectory);
      declared.set(name, from);
    }
  }

  return declared;
}

function walkPackageJsonPaths(files: Record<string, unknown>, prefix: string[] = []): string[] {
  const paths: string[] = [];

  for (const [key, value] of Object.entries(files)) {
    const next = [...prefix, key];
    if (key === "package.json" && isFileEntry(value)) {
      paths.push(next.join("/"));
      continue;
    }

    if (value && typeof value === "object" && !Array.isArray(value)) {
      paths.push(...walkPackageJsonPaths(value as Record<string, unknown>, next));
    }
  }

  return paths.sort((left, right) => left.localeCompare(right));
}

function isFileEntry(value: unknown): value is [string, ...unknown[]] {
  return Array.isArray(value) && typeof value[0] === "string";
}

function packageJsonContents(files: Record<string, unknown>, packageJsonPath: string): string {
  const segments = packageJsonPath.split("/");
  let current: unknown = files;

  for (const segment of segments) {
    if (!current || typeof current !== "object" || Array.isArray(current)) {
      return "";
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return isFileEntry(current) ? current[0] : "";
}

function parseManifest(source: string): Record<string, unknown> | undefined {
  try {
    const parsed = JSON.parse(source) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return undefined;
    }

    return parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function dependencyNames(manifest: Record<string, unknown>): string[] {
  const names: string[] = [];

  for (const field of ["dependencies", "devDependencies"] as const) {
    const value = manifest[field];
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }

    names.push(...Object.keys(value));
  }

  return names;
}

function resolveInstalledPackageJson(
  directory: string,
  fromDirectories: readonly string[],
  packageName: string,
): string | undefined {
  const segments = packageName.split("/");

  for (const fromDirectory of fromDirectories) {
    let current = path.join(directory, fromDirectory);

    while (true) {
      const candidate = path.join(current, "node_modules", ...segments, "package.json");
      if (existsSync(candidate)) {
        return candidate;
      }

      const parent = path.dirname(current);
      if (parent === current) {
        break;
      }

      current = parent;
    }
  }

  return undefined;
}

function readPackageJson(packageJsonPath: string, packageName: string): Record<string, unknown> {
  try {
    return JSON.parse(readFileSync(packageJsonPath, "utf8")) as Record<string, unknown>;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load vite-plus-base blocks from "${packageName}": could not read ${packageJsonPath}: ${reason}`,
    );
  }
}

function vitePlusBaseBlocksSubpath(
  manifest: Record<string, unknown>,
  packageName: string,
): string | undefined {
  const marker = manifest.vitePlusBase;
  if (!marker || typeof marker !== "object" || Array.isArray(marker)) {
    return undefined;
  }

  const blocks = (marker as { blocks?: unknown }).blocks;
  if (blocks == null) {
    return undefined;
  }

  if (typeof blocks !== "string" || (blocks !== "." && !BLOCKS_SUBPATH.test(blocks))) {
    throw new Error(
      `Failed to load vite-plus-base blocks from "${packageName}": vitePlusBase.blocks must be "." or a relative export such as "./blocks".`,
    );
  }

  return blocks;
}

function blocksSpecifier(packageName: string, subpath: string): string {
  if (subpath === ".") {
    return packageName;
  }

  return `${packageName}/${subpath.slice(2)}`;
}

function resolveBlocksEntry(
  packageJsonPath: string,
  packageName: string,
  specifier: string,
): string {
  try {
    return createRequire(packageJsonPath).resolve(specifier);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load vite-plus-base blocks from "${packageName}" (${specifier}): ${reason}`,
    );
  }
}

async function loadBlocksModule(
  loadModule: LoadModule,
  packageName: string,
  specifier: string,
  href: string,
): Promise<unknown> {
  try {
    return await loadModule(href);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Failed to load vite-plus-base blocks from "${packageName}" (${specifier}): ${reason}`,
    );
  }
}

function blocksExport(module: unknown, packageName: string, specifier: string): unknown[] {
  const blocks = (module as { blocks?: unknown } | undefined)?.blocks;
  if (!Array.isArray(blocks)) {
    throw new Error(
      `Failed to load vite-plus-base blocks from "${packageName}" (${specifier}): the module does not export a blocks array.`,
    );
  }

  return blocks;
}

function blockAboutName(block: unknown): string | undefined {
  const about = (block as { about?: { name?: unknown } }).about;
  return typeof about?.name === "string" ? about.name : undefined;
}
