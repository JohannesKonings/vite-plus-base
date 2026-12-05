type DevEngineSpec = {
  name: string;
  version: string;
  onFail?: string;
};

type DevEngines = {
  packageManager?: DevEngineSpec;
  runtime?: DevEngineSpec;
};

type Engines = {
  node?: string;
};

export const defaultDevEngines: DevEngines = {
  packageManager: {
    name: "pnpm",
    version: "12.23.0",
    onFail: "download",
  },
  runtime: {
    name: "node",
    version: "^26.13.1",
    onFail: "download",
  },
};

export const defaultEngines: Engines = {
  node: ">=26.13.1",
};

export function mergeDevDependencies(
  existing: Record<string, string> | undefined,
  additions: Record<string, string> | undefined,
  enforced?: readonly string[],
): Record<string, string> | undefined {
  if (!additions || Object.keys(additions).length === 0) {
    return existing;
  }

  // The repository's specifier wins, including `catalog:`. A block range fills
  // only a missing name, appended after existing keys so a rerun does not
  // reorder the manifest. `enforced` replaces the specifier in place.
  const merged: Record<string, string> = { ...existing };

  for (const [name, range] of Object.entries(additions)) {
    if (enforced?.includes(name) || merged[name] == null) {
      merged[name] = range;
    }
  }

  return merged;
}

export function devDependencyAdditions(
  additions: Record<string, string> | undefined,
  dependencies: Record<string, string> | undefined,
  enforced: readonly string[],
): Record<string, string> | undefined {
  if (!additions) {
    return undefined;
  }

  const enforcedNames = new Set(enforced);
  const filtered = Object.fromEntries(
    Object.entries(additions).filter(
      ([name]) => enforcedNames.has(name) || dependencies?.[name] == null,
    ),
  );

  return Object.keys(filtered).length === 0 ? undefined : filtered;
}

function mergeDevEngineSpec(
  existing: DevEngineSpec | undefined,
  defaults: DevEngineSpec | undefined,
): DevEngineSpec | undefined {
  if (!defaults) {
    return existing;
  }

  return {
    ...existing,
    ...defaults,
  };
}

export function mergeDevEngines(
  existing: DevEngines | undefined,
  defaults: DevEngines = defaultDevEngines,
): DevEngines {
  return {
    ...existing,
    ...defaults,
    packageManager: mergeDevEngineSpec(existing?.packageManager, defaults.packageManager),
    runtime: mergeDevEngineSpec(existing?.runtime, defaults.runtime),
  };
}

export function mergeEngines(
  existing: Engines | undefined,
  defaults: Engines = defaultEngines,
): Engines {
  return {
    ...existing,
    ...defaults,
  };
}

export function formatPackageJson(
  existing: Record<string, unknown>,
  updates: {
    name?: string;
    devDependencies?: Record<string, string>;
    devEngines?: DevEngines;
    engines?: Engines;
  },
): string {
  const next = { ...existing };

  if (updates.name) {
    next.name = updates.name;
  }

  if (updates.devDependencies) {
    next.devDependencies = updates.devDependencies;
  }

  next.devEngines = mergeDevEngines(next.devEngines as DevEngines | undefined, updates.devEngines);
  next.engines = mergeEngines(next.engines as Engines | undefined, updates.engines);

  const { name, ...rest } = next;
  const ordered = typeof name === "string" ? { name, ...rest } : next;

  return `${JSON.stringify(ordered, null, 2)}\n`;
}
