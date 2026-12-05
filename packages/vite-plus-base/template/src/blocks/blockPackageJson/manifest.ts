export const MANIFEST_VERSION = 1;
export const MANIFEST_DIRECTORY = ".vite-plus-base";
export const MANIFEST_FILE = "manifest.json";
export const MANIFEST_RELATIVE_PATH = `${MANIFEST_DIRECTORY}/${MANIFEST_FILE}`;

export type DependencyStatus = "added" | "repo-owned" | "enforced";

export type ManifestDependency = {
  name: string;
  range: string;
  owner: string;
  status: DependencyStatus;
};

/**
 * Version 1 records block-declared dependencies.
 * Later versions may add `files` and `tasks`. Readers ignore unknown keys.
 */
export type VitePlusBaseManifest = {
  version: typeof MANIFEST_VERSION;
  dependencies: ManifestDependency[];
};

export type DependencyDeclaration = {
  name: string;
  range: string;
  owner: string;
  enforced: boolean;
};

export function blockSlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug || "block";
}

export function baseOwner(block: { about?: { name?: string } }): string {
  return `base:${blockSlug(block.about?.name ?? "block")}`;
}

export function toolboxOwner(packageName: string, blockName: string): string {
  return `${packageName}:${blockSlug(blockName)}`;
}

export function dependencyStatus(
  declaration: Pick<DependencyDeclaration, "name" | "enforced">,
  dependencies: Record<string, string> | undefined,
  devDependencies: Record<string, string> | undefined,
): DependencyStatus {
  if (declaration.enforced) {
    return "enforced";
  }

  if (devDependencies?.[declaration.name] != null || dependencies?.[declaration.name] != null) {
    return "repo-owned";
  }

  return "added";
}

export function createManifest(
  declarations: readonly DependencyDeclaration[],
  dependencies: Record<string, string> | undefined,
  devDependencies: Record<string, string> | undefined,
): VitePlusBaseManifest {
  const dependenciesList = declarations
    .map((declaration) => ({
      name: declaration.name,
      range: declaration.range,
      owner: declaration.owner,
      status: dependencyStatus(declaration, dependencies, devDependencies),
    }))
    .sort(
      (left, right) =>
        left.name.localeCompare(right.name) ||
        left.owner.localeCompare(right.owner) ||
        left.range.localeCompare(right.range),
    );

  return {
    version: MANIFEST_VERSION,
    dependencies: dependenciesList,
  };
}

export function formatManifest(manifest: VitePlusBaseManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

export function parseManifest(source: string): VitePlusBaseManifest | undefined {
  try {
    const parsed = JSON.parse(source) as Partial<VitePlusBaseManifest>;
    if (parsed.version !== MANIFEST_VERSION || !Array.isArray(parsed.dependencies)) {
      return undefined;
    }

    return {
      version: MANIFEST_VERSION,
      dependencies: parsed.dependencies.filter(isManifestDependency),
    };
  } catch {
    return undefined;
  }
}

function isManifestDependency(value: unknown): value is ManifestDependency {
  if (!value || typeof value !== "object") {
    return false;
  }

  const dependency = value as Partial<ManifestDependency>;
  return (
    typeof dependency.name === "string" &&
    typeof dependency.range === "string" &&
    typeof dependency.owner === "string" &&
    (dependency.status === "added" ||
      dependency.status === "repo-owned" ||
      dependency.status === "enforced")
  );
}
