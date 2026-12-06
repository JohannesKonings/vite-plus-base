import { readFile } from "node:fs/promises";
import path from "node:path";

import {
  assertVitePlusBasePlugin,
  normalizeDirectory,
  VITE_PLUS_BASE_PACKAGE_NAME,
  VITE_PLUS_BASE_PLUGIN_SUBPATH,
  type VitePlusBasePlugin,
} from "./plugin.ts";

/**
 * Contract checker for plugin packages.
 *
 * Import it from `@jaykingson/vite-plus-base/testing`, not the main entry.
 * The main entry is the config API (`defineWorkspaceConfig` and friends) and
 * stays free of test helpers. A plugin package already peers this package, so the
 * checker adds no test runner: call it from `vite-plus/test`, `node:test`, or
 * any other runner and let it throw.
 *
 * The check has two parts. The object must be a `VitePlusBasePlugin` (the same
 * check the loader runs, including `apiVersion`). When `packageRoot` is set,
 * `package.json` must peer `@jaykingson/vite-plus-base` and export
 * `./vite-plus-base`. Each block `produce` / `transition` may only write files
 * inside the plugin's `directories`: a package-relative path (`NOTES.md`,
 * `src/index.ts`) stays inside the directory bingo runs, and a repo-relative
 * path must already sit under one of those directories. `..`, absolute paths,
 * and `apps/` or `packages/` paths outside the declared directories fail.
 */
export class PluginContractError extends Error {
  readonly violations: readonly string[];

  constructor(violations: readonly string[]) {
    super(violations.join("\n"));
    this.name = "PluginContractError";
    this.violations = violations;
  }
}

export type PluginContractOptions = {
  /** Directory that contains the plugin package's `package.json`. */
  packageRoot?: string;
  /** Option values passed when producing blocks. Defaults to `""`. */
  optionValues?: Readonly<Record<string, string>>;
};

type BlockLike = {
  about?: { name?: string };
  produce?: (context: ProduceContext) => CreationLike;
  transition?: (context: ProduceContext) => CreationLike;
};

type ProduceContext = {
  options: Record<string, unknown>;
  props: Record<string, unknown>;
};

type CreationLike = {
  files?: Record<string, unknown>;
};

const REPO_ROOT_SEGMENTS = new Set(["apps", "packages"]);

export async function assertPluginContract(
  plugin: unknown,
  options: PluginContractOptions = {},
): Promise<VitePlusBasePlugin> {
  const checked = assertVitePlusBasePlugin(plugin);
  const violations: string[] = [];

  if (options.packageRoot) {
    violations.push(...(await packageViolations(options.packageRoot)));
  }

  const produceOptions: ProduceContext = {
    options: { ...options.optionValues },
    props: {},
  };

  for (const entry of checked.blocks) {
    const block = blockLike(entry);
    if (!block) {
      violations.push("A block must be an object or function with produce or transition.");
      continue;
    }

    for (const method of ["produce", "transition"] as const) {
      const create = block[method];
      if (typeof create !== "function") {
        continue;
      }

      let creation: CreationLike | undefined;
      try {
        creation = create.call(block, produceOptions);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        violations.push(`${blockLabel(block)}.${method} threw: ${message}`);
        continue;
      }

      for (const file of Object.keys(creation?.files ?? {})) {
        if (!pluginWriteAllowed(file, checked.directories)) {
          violations.push(
            `${blockLabel(block)}.${method} writes ${JSON.stringify(file)}, outside directories [${checked.directories.join(", ")}].`,
          );
        }
      }
    }
  }

  if (violations.length > 0) {
    throw new PluginContractError(violations);
  }

  return checked;
}

export function pluginWriteAllowed(file: string, directories: readonly string[]): boolean {
  const normalized = file.replace(/\\/g, "/").replace(/^\.\//, "");
  if (!normalized || normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    return false;
  }

  const segments = normalized.split("/");
  if (segments.some((segment) => segment.length === 0 || segment === "..")) {
    return false;
  }

  if (directories.some((directory) => isInsideDirectory(normalized, directory))) {
    return true;
  }

  return !REPO_ROOT_SEGMENTS.has(segments[0] ?? "");
}

function isInsideDirectory(file: string, directory: string): boolean {
  const normalizedDirectory = normalizeDirectory(directory);
  if (normalizedDirectory === ".") {
    return true;
  }

  return file === normalizedDirectory || file.startsWith(`${normalizedDirectory}/`);
}

function blockLike(value: unknown): BlockLike | undefined {
  if (typeof value === "function") {
    return value as BlockLike;
  }

  if (value && typeof value === "object") {
    return value as BlockLike;
  }

  return undefined;
}

function blockLabel(block: BlockLike): string {
  return block.about?.name ? `Block "${block.about.name}"` : "Block";
}

async function packageViolations(packageRoot: string): Promise<string[]> {
  const manifestPath = path.join(packageRoot, "package.json");
  let manifest: {
    peerDependencies?: Record<string, unknown>;
    exports?: Record<string, unknown> | string;
  };

  try {
    manifest = JSON.parse(await readFile(manifestPath, "utf8")) as typeof manifest;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return [`Could not read ${manifestPath}: ${message}`];
  }

  const violations: string[] = [];
  const peer = manifest.peerDependencies?.[VITE_PLUS_BASE_PACKAGE_NAME];
  if (typeof peer !== "string" || peer.length === 0) {
    violations.push(`package.json must declare peerDependency ${VITE_PLUS_BASE_PACKAGE_NAME}.`);
  }

  const exportKey = `./${VITE_PLUS_BASE_PLUGIN_SUBPATH}`;
  const exportsField = manifest.exports;
  const hasExport =
    typeof exportsField === "object" &&
    exportsField !== null &&
    !Array.isArray(exportsField) &&
    exportKey in exportsField;
  if (!hasExport) {
    violations.push(`package.json must export ${exportKey}.`);
  }

  return violations;
}
