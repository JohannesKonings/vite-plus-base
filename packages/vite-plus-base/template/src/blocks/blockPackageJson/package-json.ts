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

/** No other package defines `check-all`. One Vitest run covers the repo. */
export const ROOT_CHECK_ALL_SCRIPT =
  "vp check --continue-on-error && vp run check-packages && vp test";

/** At least one non-root package defines `check-all`. */
export const ROOT_CHECK_ALL_WITH_PACKAGES_SCRIPT =
  "vp check --continue-on-error && vp run check-packages && vp test && vp run -r check-all";

export function rootCheckAllScript(packageDefinesCheckAll: boolean) {
  return packageDefinesCheckAll ? ROOT_CHECK_ALL_WITH_PACKAGES_SCRIPT : ROOT_CHECK_ALL_SCRIPT;
}

function fileContents(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }

  if (Array.isArray(value) && typeof value[0] === "string") {
    return value[0];
  }

  return undefined;
}

function manifestHasCheckAllScript(contents: string) {
  try {
    const manifest = JSON.parse(contents) as { scripts?: unknown };
    const scripts = manifest.scripts;
    if (!scripts || typeof scripts !== "object" || Array.isArray(scripts)) {
      return false;
    }

    return typeof (scripts as Record<string, unknown>)["check-all"] === "string";
  } catch {
    return false;
  }
}

/**
 * True when a non-root workspace package.json in the bingo file tree defines
 * `scripts["check-all"]`. Vite+ `run.tasks` are not read.
 */
export function workspaceHasPackageCheckAll(files: Record<string, unknown>): boolean {
  function walk(node: unknown, atRoot: boolean): boolean {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return false;
    }

    for (const [key, value] of Object.entries(node)) {
      if (key === "package.json") {
        if (atRoot) {
          continue;
        }

        const contents = fileContents(value);
        if (contents && manifestHasCheckAllScript(contents)) {
          return true;
        }
        continue;
      }

      if (walk(value, false)) {
        return true;
      }
    }

    return false;
  }

  return walk(files, true);
}

function withRootScripts(
  existing: unknown,
  packageDefinesCheckAll: boolean,
  extraScripts: Record<string, string> | undefined,
  removeScripts: readonly string[] | undefined,
): Record<string, unknown> {
  const scripts =
    existing && typeof existing === "object" && !Array.isArray(existing)
      ? { ...(existing as Record<string, unknown>) }
      : {};

  for (const name of removeScripts ?? []) {
    const value = scripts[name];
    if (typeof value === "string" && value.startsWith("vp exec changeset")) {
      delete scripts[name];
    }
  }

  scripts.test = ROOT_TEST_SCRIPT;
  scripts["check-all"] = rootCheckAllScript(packageDefinesCheckAll);
  Object.assign(scripts, extraScripts);
  return scripts;
}

export function formatPackageJson(
  existing: Record<string, unknown>,
  updates: {
    name?: string;
    devDependencies?: Record<string, string>;
    devEngines?: DevEngines;
    engines?: Engines;
    packageCheckAll?: boolean;
    extraScripts?: Record<string, string>;
    removeScripts?: readonly string[];
  },
): string {
  const next = { ...existing };

  if (updates.name) {
    next.name = updates.name;
  }

  if (updates.devDependencies) {
    next.devDependencies = updates.devDependencies;
  }

  next.scripts = withRootScripts(
    next.scripts,
    updates.packageCheckAll === true,
    updates.extraScripts,
    updates.removeScripts,
  );
  next.devEngines = mergeDevEngines(next.devEngines as DevEngines | undefined, updates.devEngines);
  next.engines = mergeEngines(next.engines as Engines | undefined, updates.engines);

  const { name, ...rest } = next;
  const ordered = typeof name === "string" ? { name, ...rest } : next;

  return `${JSON.stringify(ordered, null, 2)}\n`;
}
