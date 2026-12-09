import { assertWorkspaceRegistry, type WorkspaceRegistry } from "./registry.ts";

/**
 * The only plugin interface this package defines.
 *
 * A plugin package default-exports `definePlugin(...)` from
 * `<package>/vite-plus-base` and lists `@jaykingson/vite-plus-base` as a peer
 * dependency. The base loads that subpath. It does not keep a list of plugins.
 *
 * `blocks` and `preset` use the same shape `bingo.plugins` already accepts:
 * a Stratum block (`base.createBlock`) or a preset (`base.createPreset`),
 * including a preset function. Setup writes `preset` into `bingo.plugins`.
 * `blocks` is the list the contract test produces.
 */

export const VITE_PLUS_BASE_PLUGIN_API_VERSION = 1;

/** Subpath a plugin package exports: `<package>/vite-plus-base`. */
export const VITE_PLUS_BASE_PLUGIN_SUBPATH = "vite-plus-base";

export const VITE_PLUS_BASE_PACKAGE_NAME = "@jaykingson/vite-plus-base";

export type VitePlusBasePluginStringOption = {
  type: "string";
  /** Shown by the setup prompt. */
  message: string;
  /** Used when the flag is omitted and the run is not a terminal. */
  default?: string;
};

export type VitePlusBasePluginOptions = Readonly<Record<string, VitePlusBasePluginStringOption>>;

/**
 * Preset object listed on `bingo.plugins`. A function is called with the
 * resolved create-time options (`--<plugin-id>.<option>`).
 */
export type VitePlusBasePluginPreset = {
  about?: { name?: string };
  blocks: readonly unknown[];
};

/**
 * Preset function stored on `VitePlusBasePlugin`. Taken from a method so the
 * parameter is bivariant: a preset whose options are the plugin's own keys
 * still satisfies this type. A plain function property would reject it.
 */
export type VitePlusBasePluginPresetFunction = {
  bivarianceHack(options: Readonly<Record<string, string>>): VitePlusBasePluginPreset;
}["bivarianceHack"];

type PresetFor<Options extends VitePlusBasePluginOptions | undefined> =
  | VitePlusBasePluginPreset
  | ((
      options: Options extends VitePlusBasePluginOptions
        ? { readonly [Key in keyof Options]: string }
        : Readonly<Record<string, string>>,
    ) => VitePlusBasePluginPreset);

export type VitePlusBasePlugin = {
  apiVersion: typeof VITE_PLUS_BASE_PLUGIN_API_VERSION;
  /** Flag-safe slug. Option flags are `--<id>.<option>`. Not the package name. */
  id: string;
  description: string;
  /** Blocks this plugin owns. The contract test produces these. */
  blocks: readonly unknown[];
  preset: VitePlusBasePluginPreset | VitePlusBasePluginPresetFunction;
  /**
   * Repo-relative package directories setup creates. `.` lists the preset on
   * the root workspace config. `packages/...` uses `defineLibraryConfig`.
   * Every other directory uses `defineApplicationConfig`. Defaults to `[id]`.
   */
  directories: readonly string[];
  /**
   * Registry entries this plugin contributes. `directories` of `apps/<name>`
   * and `packages/<name>` contribute too. Explicit entries overwrite those.
   * Root `defineWorkspaceConfig` entries overwrite the plugin.
   */
  apps?: WorkspaceRegistry["apps"];
  packages?: WorkspaceRegistry["packages"];
  options?: VitePlusBasePluginOptions;
};

export type VitePlusBasePluginInput<
  Options extends VitePlusBasePluginOptions | undefined = VitePlusBasePluginOptions | undefined,
> = {
  apiVersion: number;
  id: string;
  description: string;
  blocks: readonly unknown[];
  preset: PresetFor<Options>;
  directories?: readonly string[];
  apps?: WorkspaceRegistry["apps"];
  packages?: WorkspaceRegistry["packages"];
  options?: Options;
};

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export function definePlugin<
  const Options extends VitePlusBasePluginOptions | undefined,
  Preset extends PresetFor<Options>,
>(
  plugin: Omit<VitePlusBasePluginInput<Options>, "preset"> & { preset: Preset },
): Omit<VitePlusBasePlugin, "preset"> & { preset: Preset } {
  // Keep the authored preset in the return type. A function preset stays
  // callable with that plugin's option keys, which is what generated
  // `binding.preset({ ... })` typechecks against.
  return assertVitePlusBasePlugin(plugin) as Omit<VitePlusBasePlugin, "preset"> & {
    preset: Preset;
  };
}

export function assertVitePlusBasePlugin(value: unknown, label = "plugin"): VitePlusBasePlugin {
  if (!value || typeof value !== "object") {
    throw new Error(`${label} must be a VitePlusBasePlugin object (the default export).`);
  }

  const plugin = value as Record<string, unknown>;
  const id = plugin.id;
  if (typeof id !== "string" || !ID_PATTERN.test(id)) {
    throw new Error(
      `${label} needs an id of letters, numbers, "-" and "_", so option flags can be --<id>.<option>.`,
    );
  }

  const described = `Plugin "${id}"`;
  if (typeof plugin.description !== "string" || plugin.description.trim().length === 0) {
    throw new Error(`${described} needs a description.`);
  }

  if (plugin.apiVersion !== VITE_PLUS_BASE_PLUGIN_API_VERSION) {
    throw new Error(
      `${described} declares apiVersion ${String(plugin.apiVersion)}. This ${VITE_PLUS_BASE_PACKAGE_NAME} supports apiVersion ${VITE_PLUS_BASE_PLUGIN_API_VERSION}.`,
    );
  }

  if (!Array.isArray(plugin.blocks)) {
    throw new Error(`${described} needs a blocks array.`);
  }

  assertPreset(described, plugin.preset);
  const options = assertOptions(described, plugin.options);
  const directories = assertDirectories(id, plugin.directories);
  const registry = assertPluginRegistry(id, plugin.apps, plugin.packages);

  return {
    apiVersion: VITE_PLUS_BASE_PLUGIN_API_VERSION,
    id,
    description: plugin.description,
    blocks: plugin.blocks,
    preset: plugin.preset as VitePlusBasePlugin["preset"],
    directories,
    ...(registry.apps ? { apps: registry.apps } : {}),
    ...(registry.packages ? { packages: registry.packages } : {}),
    ...(options ? { options } : {}),
  };
}

function assertPluginRegistry(id: string, apps: unknown, packages: unknown): WorkspaceRegistry {
  if (apps === undefined && packages === undefined) {
    return {};
  }

  if (apps !== undefined && (!apps || typeof apps !== "object" || Array.isArray(apps))) {
    throw new Error(`Plugin "${id}" apps must be an object of folder names.`);
  }
  if (
    packages !== undefined &&
    (!packages || typeof packages !== "object" || Array.isArray(packages))
  ) {
    throw new Error(`Plugin "${id}" packages must be an object of folder names.`);
  }

  try {
    return assertWorkspaceRegistry({
      ...(apps === undefined ? {} : { apps: apps as WorkspaceRegistry["apps"] }),
      ...(packages === undefined ? {} : { packages: packages as WorkspaceRegistry["packages"] }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Plugin "${id}" registry is invalid. ${message}`);
  }
}

function assertPreset(described: string, preset: unknown): void {
  if (typeof preset === "function") {
    return;
  }

  if (
    preset &&
    typeof preset === "object" &&
    Array.isArray((preset as { blocks?: unknown }).blocks)
  ) {
    return;
  }

  throw new Error(
    `${described} needs a preset object with blocks, or a function that returns one.`,
  );
}

function assertOptions(described: string, options: unknown): VitePlusBasePluginOptions | undefined {
  if (options === undefined) {
    return undefined;
  }

  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error(`${described} options must be an object of string options.`);
  }

  const entries = Object.entries(options as Record<string, unknown>);
  for (const [name, option] of entries) {
    if (!ID_PATTERN.test(name)) {
      throw new Error(`${described} option "${name}" must be a flag-safe name.`);
    }

    if (!option || typeof option !== "object") {
      throw new Error(`${described} option "${name}" must be a string option.`);
    }

    const schema = option as Record<string, unknown>;
    if (schema.type !== "string") {
      throw new Error(`${described} option "${name}" must set type "string".`);
    }

    if (typeof schema.message !== "string" || schema.message.trim().length === 0) {
      throw new Error(`${described} option "${name}" needs a message.`);
    }

    if (schema.default !== undefined && typeof schema.default !== "string") {
      throw new Error(`${described} option "${name}" default must be a string.`);
    }
  }

  return options as VitePlusBasePluginOptions;
}

function assertDirectories(id: string, directories: unknown): readonly string[] {
  const list = directories === undefined ? [id] : directories;
  if (
    !Array.isArray(list) ||
    list.length === 0 ||
    list.some((entry) => typeof entry !== "string")
  ) {
    throw new Error(`Plugin "${id}" directories must be a non-empty list of relative paths.`);
  }

  return list.map((entry) => {
    const directory = normalizeDirectory(entry);
    if (directory === ".") {
      return directory;
    }

    if (directory.startsWith("/") || /^[A-Za-z]:/.test(directory)) {
      throw new Error(`Plugin "${id}" directory "${entry}" must be relative.`);
    }

    if (directory.split("/").includes("..")) {
      throw new Error(`Plugin "${id}" directory "${entry}" must not contain "..".`);
    }

    return directory;
  });
}

export function normalizeDirectory(directory: string): string {
  const normalized = directory.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
  return normalized.length === 0 ? "." : normalized;
}

export type PluginConfigKind = "workspace" | "library" | "application";

/** Which config helper setup uses for a directory the plugin declared. */
export function configKindForDirectory(directory: string): PluginConfigKind {
  const normalized = normalizeDirectory(directory);
  if (normalized === ".") {
    return "workspace";
  }

  if (normalized === "packages" || normalized.startsWith("packages/")) {
    return "library";
  }

  return "application";
}

/**
 * pnpm `packages` glob that covers a scaffolded directory.
 * `apps/example-app` → `apps/*`. A single segment is listed as itself.
 */
export function workspaceGlobForDirectory(directory: string): string | undefined {
  const normalized = normalizeDirectory(directory);
  if (normalized === ".") {
    return undefined;
  }

  const slash = normalized.indexOf("/");
  if (slash === -1) {
    return normalized;
  }

  return `${normalized.slice(0, slash)}/*`;
}

const PLUGIN_SPECIFIER =
  /\b(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\sfrom\s*)?["']([^"']+)["']/g;

/**
 * Package names imported as `<package>/vite-plus-base`.
 * The base package's own entry is not a plugin.
 */
export function pluginPackageNamesFromSource(source: string): string[] {
  const names = new Set<string>();
  for (const match of source.matchAll(PLUGIN_SPECIFIER)) {
    const name = packageNameFromPluginSpecifier(match[1]);
    if (name) {
      names.add(name);
    }
  }

  return [...names].sort();
}

export function packageNameFromPluginSpecifier(specifier: string): string | undefined {
  const suffix = `/${VITE_PLUS_BASE_PLUGIN_SUBPATH}`;
  if (!specifier.endsWith(suffix)) {
    return undefined;
  }

  if (
    specifier === VITE_PLUS_BASE_PACKAGE_NAME ||
    specifier.startsWith(`${VITE_PLUS_BASE_PACKAGE_NAME}/`)
  ) {
    return undefined;
  }

  const name = specifier.slice(0, -suffix.length);
  if (!name || name.startsWith(".") || name.endsWith("/")) {
    return undefined;
  }

  return name;
}

/** Base package first, then each configured plugin package, sorted. */
export function releaseAgeExcludePackages(pluginPackages: readonly string[] = []): string[] {
  const extras = [
    ...new Set(pluginPackages.map((name) => name.trim()).filter((name) => name.length > 0)),
  ]
    .filter((name) => name !== VITE_PLUS_BASE_PACKAGE_NAME)
    .sort();
  return [VITE_PLUS_BASE_PACKAGE_NAME, ...extras];
}

export function pluginImportBinding(id: string, used: ReadonlySet<string> = new Set()): string {
  const parts = id.split(/[^A-Za-z0-9]+/).filter((part) => part.length > 0);
  const camel = parts
    .map((part, index) => (index === 0 ? part : `${part[0]?.toUpperCase() ?? ""}${part.slice(1)}`))
    .join("");
  const base = /^[A-Za-z_]/.test(camel) ? camel : `plugin_${camel}`;
  let binding = base;
  let suffix = 2;
  while (used.has(binding)) {
    binding = `${base}${suffix}`;
    suffix += 1;
  }

  return binding;
}
