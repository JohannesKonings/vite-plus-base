import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

import { scaffoldViteConfigSource } from "../blocks/blockScaffoldViteConfig.ts";
import {
  applyCatalogPins,
  formatMinimalPnpmWorkspaceYaml,
  type CatalogPin,
} from "../blocks/blockPackageJson/pnpm-workspace.ts";
import {
  pluginImportSpecifier,
  pluginPackageNames,
  type CreatePlugin,
  type CreatePluginScope,
} from "./create-plugins.ts";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

const SCOPE_HELPER = {
  application: "defineApplicationConfig",
  library: "defineLibraryConfig",
  workspace: "defineWorkspaceConfig",
} as const;

const SCOPE_GLOB = {
  application: "apps/*",
  library: "packages/*",
} as const;

type PackageJson = Record<string, unknown>;

export async function readBasePackageVersion(): Promise<string> {
  const require = createRequire(import.meta.url);
  const manifest = JSON.parse(
    await readFile(require.resolve("@jaykingson/vite-plus-base/package.json"), "utf8"),
  ) as { version?: string };

  if (!manifest.version) {
    throw new Error("Could not read the @jaykingson/vite-plus-base version.");
  }

  return manifest.version;
}

export function workspaceUsesCatalog(packageJson: PackageJson, yaml: string | undefined): boolean {
  if (yaml && /^catalogs?:/m.test(yaml)) {
    return true;
  }

  return DEPENDENCY_FIELDS.some((field) => {
    const value = packageJson[field];
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }

    return Object.values(value as Record<string, unknown>).some(
      (specifier) => typeof specifier === "string" && specifier.startsWith("catalog:"),
    );
  });
}

export function ensurePackageGlobs(yaml: string, globs: readonly string[]): string {
  const lines = yaml.replace(/\n$/, "").split("\n");
  let packagesIndex = lines.findIndex((line) => line.trim() === "packages:");

  if (packagesIndex === -1) {
    if (lines.length > 0 && lines[lines.length - 1] !== "") {
      lines.push("");
    }
    lines.push("packages:");
    packagesIndex = lines.length - 1;
  }

  const present = new Set<string>();
  for (let index = packagesIndex + 1; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed.startsWith("- ")) {
      present.add(trimmed.slice(2).replace(/^['"]|['"]$/g, ""));
      continue;
    }
    if (trimmed && !lines[index].startsWith(" ") && !lines[index].startsWith("\t")) {
      break;
    }
  }

  const missing = globs.filter((glob) => !present.has(glob));
  lines.splice(packagesIndex + 1, 0, ...missing.map((glob) => `  - ${glob}`));
  return `${lines.join("\n")}\n`;
}

export function withDevDependencies(
  packageJson: PackageJson,
  additions: Record<string, string>,
  useCatalog: boolean,
): { changed: boolean; packageJson: PackageJson; pins: CatalogPin[] } {
  const existingDevDependencies = packageJson.devDependencies;
  const devDependencies: Record<string, string> =
    existingDevDependencies &&
    typeof existingDevDependencies === "object" &&
    !Array.isArray(existingDevDependencies)
      ? { ...(existingDevDependencies as Record<string, string>) }
      : {};
  const pins: CatalogPin[] = [];
  let changed = packageJson.devDependencies === undefined;

  for (const [name, range] of Object.entries(additions)) {
    const existing = findSpecifier(packageJson, name);
    if (existing !== undefined) {
      if (existing.startsWith("catalog:")) {
        pins.push({
          catalog: catalogName(existing),
          create: true,
          name,
          version: range,
        });
      }
      continue;
    }

    changed = true;
    if (useCatalog) {
      devDependencies[name] = "catalog:";
      pins.push({ catalog: "default", create: true, name, version: range });
    } else {
      devDependencies[name] = range;
    }
  }

  if (!changed) {
    return { changed: false, packageJson, pins };
  }

  return {
    changed: true,
    packageJson: { ...packageJson, devDependencies },
    pins,
  };
}

export function renderScopedConfig(options: {
  helper: (typeof SCOPE_HELPER)[CreatePluginScope];
  packageName?: string;
  plugins: readonly CreatePlugin[];
  workspace: boolean;
}): string {
  const imports = [
    ...options.plugins.map(
      (plugin) =>
        `import { ${plugin.presetExport} } from ${JSON.stringify(pluginImportSpecifier(plugin))};`,
    ),
    `import { ${options.helper} } from "@jaykingson/vite-plus-base";`,
  ];
  const bingo = [
    options.packageName
      ? `    blockPackageJson: { name: ${JSON.stringify(options.packageName)} },`
      : undefined,
    options.plugins.length > 0
      ? `    plugins: [${options.plugins.map((plugin) => `${plugin.presetExport}()`).join(", ")}],`
      : undefined,
  ].filter((line): line is string => line !== undefined);

  const fields = [
    `  bingo: {\n${bingo.join("\n")}\n  },`,
    options.workspace ? `  create: {\n    defaultTemplate: "@jaykingson",\n  },` : undefined,
    `  test: {\n    passWithNoTests: true,\n  },`,
  ].filter((line): line is string => line !== undefined);

  return `${imports.join("\n")}\n\nexport default ${options.helper}({\n${fields.join("\n")}\n});\n`;
}

export async function wireSelectedPlugins(
  directory: string,
  plugins: readonly CreatePlugin[],
  baseVersion?: string,
): Promise<void> {
  if (plugins.length === 0) {
    return;
  }

  const root = path.resolve(directory);
  const version = baseVersion ?? (await readBasePackageVersion());
  await mkdir(root, { recursive: true });

  const packageJsonPath = path.join(root, "package.json");
  const packageJson = await readPackageJson(packageJsonPath);
  const packageName = typeof packageJson.name === "string" ? packageJson.name : path.basename(root);
  const namedRoot = ensurePackageIdentity(packageJson, packageName, true);

  const workspacePath = path.join(root, "pnpm-workspace.yaml");
  let workspaceYaml = await readOptional(workspacePath);
  const useCatalog = workspaceUsesCatalog(namedRoot.packageJson, workspaceYaml);
  const pins: CatalogPin[] = [];

  const workspacePlugins = plugins.filter((plugin) => plugin.scope === "workspace");
  const rootDependencies: Record<string, string> = {
    "@jaykingson/vite-plus-base": version,
  };
  for (const plugin of workspacePlugins) {
    rootDependencies[plugin.packageName] = plugin.range;
  }
  const rooted = withDevDependencies(namedRoot.packageJson, rootDependencies, useCatalog);
  pins.push(...rooted.pins);
  if (namedRoot.changed || rooted.changed) {
    await writeJson(packageJsonPath, rooted.changed ? rooted.packageJson : namedRoot.packageJson);
  }

  await writeRootConfig(root, packageName, workspacePlugins);

  const packageScopes = ["application", "library"] as const;
  for (const scope of packageScopes) {
    const scoped = plugins.filter((plugin) => plugin.scope === scope);
    if (scoped.length === 0) {
      continue;
    }

    workspaceYaml = ensurePackageGlobs(workspaceYaml ?? formatMinimalPnpmWorkspaceYaml(), [
      SCOPE_GLOB[scope],
    ]);

    for (const plugin of scoped) {
      for (const directoryName of pluginPackageNames(plugin)) {
        await wirePluginPackage(root, scope, plugin, directoryName, version, useCatalog, pins);
      }
    }
  }

  const pinnedYaml = applyCatalogPins(workspaceYaml ?? formatMinimalPnpmWorkspaceYaml(), pins);
  if (
    workspaceYaml !== undefined ||
    pins.length > 0 ||
    plugins.some((plugin) => plugin.scope !== "workspace")
  ) {
    await writeIfChanged(workspacePath, pinnedYaml);
  }
}

async function wirePluginPackage(
  root: string,
  scope: "application" | "library",
  plugin: CreatePlugin,
  directoryName: string,
  version: string,
  useCatalog: boolean,
  pins: CatalogPin[],
): Promise<void> {
  const packageDirectory = path.join(
    root,
    scope === "application" ? "apps" : "packages",
    directoryName,
  );
  await mkdir(packageDirectory, { recursive: true });
  const manifestPath = path.join(packageDirectory, "package.json");
  const namedPackage = ensurePackageIdentity(
    await readPackageJson(manifestPath),
    directoryName,
    false,
  );
  const updated = withDevDependencies(
    namedPackage.packageJson,
    {
      "@jaykingson/vite-plus-base": version,
      [plugin.packageName]: plugin.range,
    },
    useCatalog,
  );
  pins.push(...updated.pins);
  if (namedPackage.changed || updated.changed) {
    await writeJson(manifestPath, updated.changed ? updated.packageJson : namedPackage.packageJson);
  }
  await writePackageConfig(packageDirectory, scope, plugin);
}

async function writeRootConfig(
  root: string,
  packageName: string,
  workspacePlugins: readonly CreatePlugin[],
): Promise<void> {
  const configPath = path.join(root, "vite.config.ts");
  const current = await readOptional(configPath);
  const canonical = renderScopedConfig({
    helper: "defineWorkspaceConfig",
    packageName,
    plugins: workspacePlugins,
    workspace: true,
  });

  if (current === undefined || current === scaffoldViteConfigSource) {
    await writeIfChanged(configPath, canonical);
    return;
  }

  if (workspacePlugins.every((plugin) => current.includes(`${plugin.presetExport}()`))) {
    if (current.includes("defineWorkspaceConfig")) {
      return;
    }
  }

  if (current.includes("defineWorkspaceConfig")) {
    await writeIfChanged(configPath, insertPlugins(current, workspacePlugins));
    return;
  }

  await writeIfChanged(configPath, canonical);
}

async function writePackageConfig(
  packageDirectory: string,
  scope: "application" | "library",
  plugin: CreatePlugin,
): Promise<void> {
  const configPath = path.join(packageDirectory, "vite.config.ts");
  const current = await readOptional(configPath);
  const canonical = renderScopedConfig({
    helper: SCOPE_HELPER[scope],
    plugins: [plugin],
    workspace: false,
  });

  if (current === undefined) {
    await writeIfChanged(configPath, canonical);
    return;
  }

  if (current.includes(`${plugin.presetExport}()`)) {
    return;
  }

  await writeIfChanged(configPath, insertPlugins(current, [plugin]));
}

function insertPlugins(source: string, plugins: readonly CreatePlugin[]): string {
  let next = source;

  for (const plugin of plugins) {
    const specifier = pluginImportSpecifier(plugin);
    if (!next.includes(specifier)) {
      next = `import { ${plugin.presetExport} } from ${JSON.stringify(specifier)};\n${next}`;
    }

    if (next.includes(`${plugin.presetExport}()`)) {
      continue;
    }

    if (next.includes("plugins: [")) {
      next = next.replace("plugins: [", `plugins: [${plugin.presetExport}(), `);
      continue;
    }

    if (next.includes("bingo: {")) {
      next = next.replace("bingo: {", `bingo: {\n    plugins: [${plugin.presetExport}()],`);
      continue;
    }

    throw new Error(
      `Could not add ${plugin.id} to vite.config.ts. Add ${plugin.presetExport}() to bingo.plugins.`,
    );
  }

  return next.endsWith("\n") ? next : `${next}\n`;
}

function ensurePackageIdentity(
  packageJson: PackageJson,
  name: string,
  keepExistingPrivate: boolean,
): { changed: boolean; packageJson: PackageJson } {
  const next = { ...packageJson };
  let changed = false;

  if (typeof next.name !== "string") {
    next.name = name;
    changed = true;
  }

  if (next.private === undefined) {
    next.private = true;
    changed = true;
  } else if (!keepExistingPrivate && next.private !== true) {
    next.private = true;
    changed = true;
  }

  if (next.type === undefined) {
    next.type = "module";
    changed = true;
  }

  return { changed, packageJson: changed ? next : packageJson };
}

function findSpecifier(packageJson: PackageJson, name: string): string | undefined {
  for (const field of DEPENDENCY_FIELDS) {
    const value = packageJson[field];
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }

    const specifier = (value as Record<string, unknown>)[name];
    if (typeof specifier === "string") {
      return specifier;
    }
  }

  return undefined;
}

function catalogName(specifier: string): string {
  const name = specifier.slice("catalog:".length);
  return name.length > 0 ? name : "default";
}

async function readPackageJson(filePath: string): Promise<PackageJson> {
  const source = await readOptional(filePath);
  if (source === undefined) {
    return {};
  }

  return JSON.parse(source) as PackageJson;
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

async function writeJson(filePath: string, value: PackageJson): Promise<void> {
  await writeIfChanged(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

async function writeIfChanged(filePath: string, content: string): Promise<void> {
  const current = await readOptional(filePath);
  if (current === content) {
    return;
  }

  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, content);
}
