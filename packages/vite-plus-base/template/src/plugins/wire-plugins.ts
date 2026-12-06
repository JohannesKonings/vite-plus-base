import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createRequire } from "node:module";

import {
  configKindForDirectory,
  normalizeDirectory,
  pluginImportBinding,
  workspaceGlobForDirectory,
  type PluginConfigKind,
  type VitePlusBasePlugin,
} from "../../../src/plugin.ts";
import { scaffoldViteConfigSource } from "../blocks/blockScaffoldViteConfig.ts";
import {
  applyCatalogPins,
  formatMinimalPnpmWorkspaceYaml,
  type CatalogPin,
} from "../blocks/blockPackageJson/pnpm-workspace.ts";
import type { ResolvedPlugin } from "./load-plugin.ts";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

const SCOPE_HELPER = {
  application: "defineApplicationConfig",
  library: "defineLibraryConfig",
  workspace: "defineWorkspaceConfig",
} as const;

type PackageJson = Record<string, unknown>;

type Placement = {
  directory: string;
  kind: PluginConfigKind;
  plugins: ResolvedPlugin[];
};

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

export function placementsFor(plugins: readonly ResolvedPlugin[]): Placement[] {
  const grouped = new Map<string, ResolvedPlugin[]>();
  for (const plugin of plugins) {
    for (const directory of plugin.directories) {
      const key = normalizeDirectory(directory);
      const list = grouped.get(key) ?? [];
      list.push(plugin);
      grouped.set(key, list);
    }
  }

  return [...grouped.entries()].map(([directory, group]) => ({
    directory,
    kind: configKindForDirectory(directory),
    plugins: group,
  }));
}

export function renderScopedConfig(options: {
  helper: (typeof SCOPE_HELPER)[PluginConfigKind];
  optionValues: Readonly<Record<string, Readonly<Record<string, string>>>>;
  packageName?: string;
  plugins: readonly ResolvedPlugin[];
  workspace: boolean;
}): string {
  const used = new Set<string>();
  const bindings = new Map<string, string>();
  for (const plugin of options.plugins) {
    const binding = pluginImportBinding(plugin.id, used);
    used.add(binding);
    bindings.set(plugin.packageName, binding);
  }

  const imports = [
    ...options.plugins.map((plugin) => {
      const binding = bindings.get(plugin.packageName) ?? plugin.id;
      return `import ${binding} from ${JSON.stringify(`${plugin.packageName}/vite-plus-base`)};`;
    }),
    `import { ${options.helper} } from "@jaykingson/vite-plus-base";`,
  ];
  const calls = options.plugins.map((plugin) => {
    const binding = bindings.get(plugin.packageName) ?? plugin.id;
    return presetExpression(binding, plugin, options.optionValues[plugin.id] ?? {});
  });
  const bingo = [
    options.packageName
      ? `    blockPackageJson: { name: ${JSON.stringify(options.packageName)} },`
      : undefined,
    calls.length > 0 ? `    plugins: [${calls.join(", ")}],` : undefined,
  ].filter((line): line is string => line !== undefined);

  const fields = [
    `  bingo: {\n${bingo.join("\n")}\n  },`,
    options.workspace ? `  create: {\n    defaultTemplate: "@jaykingson",\n  },` : undefined,
    `  test: {\n    passWithNoTests: true,\n  },`,
  ].filter((line): line is string => line !== undefined);

  return `${imports.join("\n")}\n\nexport default ${options.helper}({\n${fields.join("\n")}\n});\n`;
}

export function presetExpression(
  binding: string,
  plugin: VitePlusBasePlugin,
  values: Readonly<Record<string, string>>,
): string {
  if (typeof plugin.preset !== "function") {
    return `${binding}.preset`;
  }

  const entries = Object.entries(values);
  if (entries.length === 0) {
    return `${binding}.preset({})`;
  }

  const object = `{ ${entries
    .map(
      ([key, value]) =>
        `${/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) ? key : JSON.stringify(key)}: ${JSON.stringify(value)}`,
    )
    .join(", ")} }`;
  return `${binding}.preset(${object})`;
}

export async function wireSelectedPlugins(
  directory: string,
  plugins: readonly ResolvedPlugin[],
  optionValues: Readonly<Record<string, Readonly<Record<string, string>>>> = {},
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
  const groups = placementsFor(plugins);
  const workspacePlugins = groups
    .filter((group) => group.kind === "workspace")
    .flatMap((group) => group.plugins);

  const rootDependencies: Record<string, string> = {
    "@jaykingson/vite-plus-base": version,
  };
  for (const plugin of workspacePlugins) {
    rootDependencies[plugin.packageName] = plugin.version;
  }
  const rooted = withDevDependencies(namedRoot.packageJson, rootDependencies, useCatalog);
  pins.push(...rooted.pins);
  if (namedRoot.changed || rooted.changed) {
    await writeJson(packageJsonPath, rooted.changed ? rooted.packageJson : namedRoot.packageJson);
  }

  await writeRootConfig(root, packageName, workspacePlugins, optionValues);

  const packageGroups = groups.filter(
    (group): group is Placement & { kind: "application" | "library" } => group.kind !== "workspace",
  );
  const globs = [
    ...new Set(
      packageGroups
        .map((group) => workspaceGlobForDirectory(group.directory))
        .filter((glob): glob is string => glob !== undefined),
    ),
  ];
  if (globs.length > 0) {
    workspaceYaml = ensurePackageGlobs(workspaceYaml ?? formatMinimalPnpmWorkspaceYaml(), globs);
  }

  for (const group of packageGroups) {
    const packageDirectory = path.join(root, group.directory);
    await mkdir(packageDirectory, { recursive: true });
    const manifestPath = path.join(packageDirectory, "package.json");
    const packageDependencies: Record<string, string> = {
      "@jaykingson/vite-plus-base": version,
    };
    for (const plugin of group.plugins) {
      packageDependencies[plugin.packageName] = plugin.version;
    }
    const namedPackage = ensurePackageIdentity(
      await readPackageJson(manifestPath),
      path.basename(group.directory),
      false,
    );
    const updated = withDevDependencies(namedPackage.packageJson, packageDependencies, useCatalog);
    pins.push(...updated.pins);
    if (namedPackage.changed || updated.changed) {
      await writeJson(
        manifestPath,
        updated.changed ? updated.packageJson : namedPackage.packageJson,
      );
    }
    await writePackageConfig(packageDirectory, group.kind, group.plugins, optionValues);
  }

  const pinnedYaml = applyCatalogPins(workspaceYaml ?? formatMinimalPnpmWorkspaceYaml(), pins);
  if (workspaceYaml !== undefined || pins.length > 0 || packageGroups.length > 0) {
    await writeIfChanged(workspacePath, pinnedYaml);
  }
}

async function writeRootConfig(
  root: string,
  packageName: string,
  workspacePlugins: readonly ResolvedPlugin[],
  optionValues: Readonly<Record<string, Readonly<Record<string, string>>>>,
): Promise<void> {
  const configPath = path.join(root, "vite.config.ts");
  const current = await readOptional(configPath);
  const canonical = renderScopedConfig({
    helper: "defineWorkspaceConfig",
    optionValues,
    packageName,
    plugins: workspacePlugins,
    workspace: true,
  });

  if (current === undefined || current === scaffoldViteConfigSource) {
    await writeIfChanged(configPath, canonical);
    return;
  }

  if (workspacePlugins.every((plugin) => current.includes(presetCallMarker(plugin)))) {
    if (current.includes("defineWorkspaceConfig")) {
      return;
    }
  }

  if (current.includes("defineWorkspaceConfig")) {
    await writeIfChanged(configPath, insertPlugins(current, workspacePlugins, optionValues));
    return;
  }

  await writeIfChanged(configPath, canonical);
}

async function writePackageConfig(
  packageDirectory: string,
  kind: "application" | "library",
  plugins: readonly ResolvedPlugin[],
  optionValues: Readonly<Record<string, Readonly<Record<string, string>>>>,
): Promise<void> {
  const configPath = path.join(packageDirectory, "vite.config.ts");
  const current = await readOptional(configPath);
  const canonical = renderScopedConfig({
    helper: SCOPE_HELPER[kind],
    optionValues,
    plugins,
    workspace: false,
  });

  if (current === undefined) {
    await writeIfChanged(configPath, canonical);
    return;
  }

  if (plugins.every((plugin) => current.includes(presetCallMarker(plugin)))) {
    return;
  }

  await writeIfChanged(configPath, insertPlugins(current, plugins, optionValues));
}

function presetCallMarker(plugin: ResolvedPlugin): string {
  return `${pluginImportBinding(plugin.id)}.preset`;
}

function insertPlugins(
  source: string,
  plugins: readonly ResolvedPlugin[],
  optionValues: Readonly<Record<string, Readonly<Record<string, string>>>>,
): string {
  let next = source;
  const used = new Set<string>();

  for (const plugin of plugins) {
    const binding = pluginImportBinding(plugin.id, used);
    used.add(binding);
    const specifier = `${plugin.packageName}/vite-plus-base`;
    if (!next.includes(specifier)) {
      next = `import ${binding} from ${JSON.stringify(specifier)};\n${next}`;
    }

    const expression = presetExpression(binding, plugin, optionValues[plugin.id] ?? {});
    if (next.includes(expression) || next.includes(`${binding}.preset`)) {
      continue;
    }

    if (next.includes("plugins: [")) {
      next = next.replace("plugins: [", `plugins: [${expression}, `);
      continue;
    }

    if (next.includes("bingo: {")) {
      next = next.replace("bingo: {", `bingo: {\n    plugins: [${expression}],`);
      continue;
    }

    throw new Error(
      `Could not add ${plugin.packageName} to vite.config.ts. Add ${expression} to bingo.plugins.`,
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
