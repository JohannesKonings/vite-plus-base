/**
 * Plugins the template can select at setup.
 *
 * The list lives in this package, not in `@jaykingson/create`. That package is a
 * manifest: Vite+ reads `createConfig.templates` and then runs this package's
 * bin. It does not read plugin metadata, and `vp run bingo` never loads it.
 * Setup is the only step that needs the npm name, the preset export, and the
 * config scope, and setup runs here.
 */
export type CreatePluginScope = "workspace" | "library" | "application";

export type CreatePlugin = {
  id: string;
  label: string;
  packageName: string;
  /** Package export that provides the preset, such as `./bingo-blocks`. */
  subpath: string;
  /** Named export called with no arguments, such as `cdkToolbox`. */
  presetExport: string;
  /** Specifier written when the workspace is not already using the pnpm catalog. */
  range: string;
  scope: CreatePluginScope;
  /**
   * Package directory names under `apps/` or `packages/`.
   * Defaults to `[id]`. The preset keys off these package names.
   */
  directories?: readonly string[];
};

export const CREATE_PLUGINS: readonly CreatePlugin[] = [
  {
    id: "cdk-toolbox",
    label: "CDK toolbox",
    packageName: "@jaykingson/cdk-toolbox",
    subpath: "./bingo-blocks",
    presetExport: "cdkToolbox",
    range: "0.0.2",
    scope: "application",
    directories: ["cdk-app", "cdk-account-setup"],
  },
];

const PACKAGE_DIRECTORY_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function pluginPackageNames(plugin: CreatePlugin): readonly string[] {
  const names = plugin.directories?.length ? plugin.directories : [plugin.id];
  for (const name of names) {
    if (!PACKAGE_DIRECTORY_NAME.test(name)) {
      throw new Error(
        `Plugin "${plugin.id}" has an invalid package directory "${name}". Use lowercase letters, numbers, and hyphens.`,
      );
    }
  }
  return names;
}

export function pluginImportSpecifier(plugin: CreatePlugin): string {
  const suffix = plugin.subpath.startsWith("./") ? plugin.subpath.slice(1) : plugin.subpath;
  return `${plugin.packageName}${suffix}`;
}

export function resolvePluginIds(
  ids: readonly string[],
  known: readonly CreatePlugin[] = CREATE_PLUGINS,
): CreatePlugin[] {
  const unknown = [...new Set(ids.filter((id) => !known.some((plugin) => plugin.id === id)))];
  if (unknown.length > 0) {
    const available = known.map((plugin) => plugin.id).join(", ") || "(none)";
    throw new Error(`Unknown plugin "${unknown.join(", ")}". Known plugins: ${available}.`);
  }

  const wanted = new Set(ids);
  return known.filter((plugin) => wanted.has(plugin.id));
}

export function formatKnownPlugins(known: readonly CreatePlugin[] = CREATE_PLUGINS): string {
  if (known.length === 0) {
    return "Known plugins: (none)";
  }

  return [
    "Known plugins:",
    ...known.map((plugin) => {
      const place = plugin.directories?.length
        ? `${plugin.scope}: ${plugin.directories.join(", ")}`
        : plugin.scope;
      return `  ${plugin.id}  ${plugin.label} (${plugin.packageName}, ${place})`;
    }),
  ].join("\n");
}
