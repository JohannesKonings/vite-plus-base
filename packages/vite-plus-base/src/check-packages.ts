import {
  hasPublicPackage,
  registryDirectory,
  registryDirectoryPath,
  type WorkspaceRegistry,
} from "./registry.ts";

export type PackageManifestState = {
  /** Parsed `private` when package.json exists. `undefined` means the file is absent. */
  manifest?: {
    private?: boolean;
  };
};

export type CheckRegistryInput = {
  registry: WorkspaceRegistry;
  /** Workspace package directories from pnpm, relative, without `package.json`. */
  workspacePackageDirs: readonly string[];
  /** Directories that exist on disk, relative. */
  existingDirectories: ReadonlySet<string>;
  /** package.json state keyed by the same relative directory. */
  packages: ReadonlyMap<string, PackageManifestState>;
};

/**
 * Registry failures. Each string names the path and the edit that fixes it.
 * Empty means the workspace matches the registry.
 */
export function checkRegistry(input: CheckRegistryInput): string[] {
  const violations: string[] = [];
  const registry = input.registry;
  const workspaceDirs = new Set(input.workspacePackageDirs.map(normalize));

  for (const directory of [...workspaceDirs].sort()) {
    violations.push(...checkWorkspaceDirectory(directory, registry));
  }

  for (const name of Object.keys(registry.apps ?? {}).sort()) {
    violations.push(
      ...checkDeclaredEntry({
        kind: "app",
        name,
        isPublic: false,
        workspaceDirs,
        existingDirectories: input.existingDirectories,
        packages: input.packages,
      }),
    );
  }

  for (const name of Object.keys(registry.packages ?? {}).sort()) {
    const entry = registry.packages?.[name];
    violations.push(
      ...checkDeclaredEntry({
        kind: "package",
        name,
        isPublic: entry?.public === true,
        workspaceDirs,
        existingDirectories: input.existingDirectories,
        packages: input.packages,
      }),
    );
  }

  return violations;
}

export function formatCheckPackagesReport(violations: readonly string[]): string {
  return violations.map((violation) => `check-packages: ${violation}`).join("\n\n");
}

function checkWorkspaceDirectory(directory: string, registry: WorkspaceRegistry): string[] {
  const parsed = registryDirectory(directory);
  if (!parsed) {
    return [
      `${directory} is a workspace package outside apps/<name> and packages/<name>. Move it to apps/<name> or packages/<name> and declare it in defineWorkspaceConfig.`,
    ];
  }

  const declaredApp = registry.apps?.[parsed.name] !== undefined;
  const declaredPackage = registry.packages?.[parsed.name] !== undefined;

  if (parsed.kind === "app") {
    if (!declaredApp && declaredPackage) {
      return [
        `${parsed.name} is declared as a package (packages.${parsed.name}) but the workspace package is apps/${parsed.name}. Move it to packages/${parsed.name}.`,
      ];
    }
    if (!declaredApp) {
      return [
        `apps/${parsed.name} is a workspace package and is not declared. Add it to defineWorkspaceConfig({ apps: { ${parsed.name}: {} } }).`,
      ];
    }
    return [];
  }

  if (!declaredPackage && declaredApp) {
    return [
      `${parsed.name} is declared as an app (apps.${parsed.name}) but the workspace package is packages/${parsed.name}. Move it to apps/${parsed.name}.`,
    ];
  }
  if (!declaredPackage) {
    return [
      `packages/${parsed.name} is a workspace package and is not declared. Add it to defineWorkspaceConfig({ packages: { ${parsed.name}: { public: false } } }).`,
    ];
  }

  return [];
}

function checkDeclaredEntry(input: {
  kind: "app" | "package";
  name: string;
  isPublic: boolean;
  workspaceDirs: ReadonlySet<string>;
  existingDirectories: ReadonlySet<string>;
  packages: ReadonlyMap<string, PackageManifestState>;
}): string[] {
  const directory = registryDirectoryPath(input.kind, input.name);
  const label = input.kind === "app" ? `apps.${input.name}` : `packages.${input.name}`;
  const violations: string[] = [];

  if (!input.existingDirectories.has(directory)) {
    return [
      `${label} is declared but ${directory} does not exist. Create ${directory} or remove ${label} from defineWorkspaceConfig.`,
    ];
  }

  if (!input.workspaceDirs.has(directory)) {
    violations.push(
      `${directory} is declared but pnpm-workspace.yaml does not include it. Add a packages glob that covers ${directory}.`,
    );
  }

  const state = input.packages.get(directory);
  if (!state?.manifest) {
    violations.push(
      `${directory} is declared but has no package.json. Add ${directory}/package.json or remove ${label} from defineWorkspaceConfig.`,
    );
    return violations;
  }

  const privacy = privacyViolation({
    directory,
    label,
    isPublic: input.isPublic,
    privateFlag: state.manifest.private,
  });
  if (privacy) {
    violations.push(privacy);
  }

  return violations;
}

function privacyViolation(input: {
  directory: string;
  label: string;
  isPublic: boolean;
  privateFlag: boolean | undefined;
}): string | undefined {
  if (!input.isPublic) {
    if (input.privateFlag === true) {
      return undefined;
    }

    const actual = input.privateFlag === undefined ? "omits private" : 'sets "private" to false';
    return `${input.directory}/package.json ${actual}, but ${input.label} is not public. Apps and non-public packages must set "private" to true. Run vp run bingo to sync it.`;
  }

  if (input.privateFlag !== true) {
    return undefined;
  }

  return `${input.directory}/package.json sets "private" to true, but ${input.label}.public is true. Public packages must omit private or set it to false. Run vp run bingo to sync it.`;
}

function normalize(directory: string): string {
  return directory.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
}

export function registryHasPublicPackage(registry: WorkspaceRegistry | undefined): boolean {
  return hasPublicPackage(registry);
}
