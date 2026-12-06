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
  ownedNames?: ReadonlySet<string>,
): Record<string, string> | undefined {
  if (!additions || Object.keys(additions).length === 0) {
    return existing;
  }

  const next = { ...existing };

  for (const [name, range] of Object.entries(additions)) {
    if (ownedNames?.has(name) || (existing && Object.hasOwn(existing, name))) {
      continue;
    }

    next[name] = range;
  }

  return Object.keys(next).length > 0 ? next : undefined;
}

export function applyDeclaredDevDependencies(
  existing: Record<string, unknown>,
  devDependencies: Record<string, string> | undefined,
): string {
  const next = { ...existing };

  if (devDependencies) {
    next.devDependencies = devDependencies;
  }

  return `${JSON.stringify(next, null, 2)}\n`;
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

/** Root Vitest script. `vp test` stays the built-in; `vp run test` runs this script. */
export const ROOT_TEST_SCRIPT = "vp test";

/**
 * Root gate. `vp run -r check-all` includes this script; Vite+ prunes that
 * root self-reference, so the recursive run is the other packages.
 */
export const ROOT_CHECK_ALL_SCRIPT = "vp check && vp run -r test && vp run -r check-all";

/** Exits 0. Real packages replace this with their own `check-*` tasks. */
export const WORKSPACE_CHECKS_SCRIPT = 'node --eval "process.exit(0)"';

export function formatWorkspaceChecksPackageJson(rootName: string | undefined) {
  const name = rootName && rootName.length > 0 ? `${rootName}-checks` : "workspace-checks";
  return `${JSON.stringify(
    {
      name,
      private: true,
      scripts: {
        "check-all": WORKSPACE_CHECKS_SCRIPT,
      },
    },
    null,
    2,
  )}\n`;
}

function withRootScripts(existing: unknown): Record<string, unknown> {
  const scripts =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};

  scripts.test = ROOT_TEST_SCRIPT;
  scripts["check-all"] = ROOT_CHECK_ALL_SCRIPT;
  return scripts;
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

  next.scripts = withRootScripts(next.scripts);
  next.devEngines = mergeDevEngines(next.devEngines as DevEngines | undefined, updates.devEngines);
  next.engines = mergeEngines(next.engines as Engines | undefined, updates.engines);

  const { name, ...rest } = next;
  const ordered = typeof name === "string" ? { name, ...rest } : next;

  return `${JSON.stringify(ordered, null, 2)}\n`;
}
