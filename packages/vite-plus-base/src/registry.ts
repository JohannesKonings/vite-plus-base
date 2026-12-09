import { z } from "zod";

/**
 * Folder name under `apps/` or `packages/`. One path segment, so
 * `apps/<name>` and `packages/<name>` stay the only package roots.
 */
export const REGISTRY_NAME_PATTERN: RegExp = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export const workspaceAppEntrySchema: z.ZodObject<Record<string, never>> = z.object({}).strict();

export const workspacePackageEntrySchema: z.ZodObject<{
  public: z.ZodBoolean;
}> = z
  .object({
    public: z.boolean(),
  })
  .strict();

export const workspaceRegistrySchema: z.ZodObject<{
  apps: z.ZodOptional<z.ZodRecord<z.ZodString, typeof workspaceAppEntrySchema>>;
  packages: z.ZodOptional<z.ZodRecord<z.ZodString, typeof workspacePackageEntrySchema>>;
}> = z.object({
  apps: z.record(z.string(), workspaceAppEntrySchema).optional(),
  packages: z.record(z.string(), workspacePackageEntrySchema).optional(),
});

/** An app entry. Apps are private and live in `apps/<name>`. */
export type WorkspaceAppEntry = z.infer<typeof workspaceAppEntrySchema>;

/** A library entry. `public` selects whether Changesets publishes it. */
export type WorkspacePackageEntry = z.infer<typeof workspacePackageEntrySchema>;

/**
 * Workspace package registry on `defineWorkspaceConfig`.
 * Keys are folder names, not npm package names.
 */
export type WorkspaceRegistry = z.infer<typeof workspaceRegistrySchema>;

/** Non-enumerable slot so Vite never sees `apps` or `packages` on the config. */
export const workspaceRegistryOptions: unique symbol = Symbol.for(
  "@jaykingson/vite-plus-base/workspace-registry",
);

export function stashWorkspaceRegistry<T>(config: T, registry: WorkspaceRegistry): T {
  if (registry.apps === undefined && registry.packages === undefined) {
    return config;
  }

  const checked = assertWorkspaceRegistry(registry);

  if (typeof config === "function") {
    return ((...args: unknown[]) => {
      const resolved = (config as (...inner: unknown[]) => unknown)(...args);
      return resolved instanceof Promise
        ? resolved.then((value) => stashWorkspaceRegistry(value, checked))
        : stashWorkspaceRegistry(resolved, checked);
    }) as T;
  }

  if (config && typeof config === "object") {
    Object.defineProperty(config, workspaceRegistryOptions, {
      configurable: true,
      enumerable: false,
      value: checked,
      writable: false,
    });
  }

  return config;
}

export function readStashedRegistry(config: object): WorkspaceRegistry | undefined {
  return (config as { [workspaceRegistryOptions]?: WorkspaceRegistry })[workspaceRegistryOptions];
}

export function assertRegistryName(kind: "apps" | "packages", name: string): void {
  if (!REGISTRY_NAME_PATTERN.test(name)) {
    throw new Error(
      `${kind} key ${JSON.stringify(name)} must be a single folder name (letters, numbers, ".", "_", "-") so it maps to ${kind}/${name}.`,
    );
  }
}

export function assertWorkspaceRegistry(registry: WorkspaceRegistry): WorkspaceRegistry {
  for (const [name, entry] of Object.entries(registry.apps ?? {})) {
    assertRegistryName("apps", name);
    if (!entry || typeof entry !== "object" || Object.keys(entry).length > 0) {
      throw new Error(`apps.${name} must be {}. Apps have no options.`);
    }
  }

  for (const [name, entry] of Object.entries(registry.packages ?? {})) {
    assertRegistryName("packages", name);
    if (!entry || typeof entry !== "object" || Object.keys(entry).length !== 1) {
      throw new Error(`packages.${name} must be { public: true } or { public: false }.`);
    }
    if (typeof entry.public !== "boolean") {
      throw new Error(`packages.${name}.public must be true or false.`);
    }
  }

  return registry;
}

export function emptyRegistry(): WorkspaceRegistry {
  return {};
}

export function hasPublicPackage(registry: WorkspaceRegistry | undefined): boolean {
  return Object.values(registry?.packages ?? {}).some((entry) => entry.public === true);
}

/**
 * The runner passes the merged registry, including plugin entries.
 * `produceTemplate` does not run `prepare`, so blocks also parse the root config.
 */
export function registryFromOptionsOrSource(
  optionsRegistry: WorkspaceRegistry | undefined,
  source: string | undefined,
): WorkspaceRegistry {
  if (
    optionsRegistry &&
    (optionsRegistry.apps !== undefined || optionsRegistry.packages !== undefined)
  ) {
    return optionsRegistry;
  }

  return source ? parseWorkspaceRegistrySource(source) : {};
}

/**
 * Later registries overwrite the same folder name. Callers pass plugin
 * registries first and the root `defineWorkspaceConfig` registry last.
 */
export function mergeWorkspaceRegistries(layers: readonly WorkspaceRegistry[]): WorkspaceRegistry {
  const apps: Record<string, WorkspaceAppEntry> = {};
  const packages: Record<string, WorkspacePackageEntry> = {};

  for (const layer of layers) {
    Object.assign(apps, layer.apps);
    Object.assign(packages, layer.packages);
  }

  const merged: WorkspaceRegistry = {};
  if (Object.keys(apps).length > 0) {
    merged.apps = apps;
  }
  if (Object.keys(packages).length > 0) {
    merged.packages = packages;
  }
  return merged;
}

export type RegistryDirectory = {
  kind: "app" | "package";
  name: string;
};

/** `apps/<name>` or `packages/<name>`. Anything else is not a registry path. */
export function registryDirectory(directory: string): RegistryDirectory | undefined {
  const normalized = directory.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
  const match = /^(apps|packages)\/([^/]+)$/.exec(normalized);
  if (!match) {
    return undefined;
  }

  const name = match[2];
  if (!name || !REGISTRY_NAME_PATTERN.test(name)) {
    return undefined;
  }

  return {
    kind: match[1] === "apps" ? "app" : "package",
    name,
  };
}

/**
 * Registry entries a plugin contributes.
 * `directories` of `apps/<name>` and `packages/<name>` are included.
 * Explicit `apps` and `packages` on the plugin overwrite those for the same name.
 */
export function registryFromPlugin(plugin: {
  directories?: readonly string[];
  apps?: WorkspaceRegistry["apps"];
  packages?: WorkspaceRegistry["packages"];
}): WorkspaceRegistry {
  const apps: Record<string, WorkspaceAppEntry> = {};
  const packages: Record<string, WorkspacePackageEntry> = {};

  for (const directory of plugin.directories ?? []) {
    const parsed = registryDirectory(directory);
    if (!parsed) {
      continue;
    }

    if (parsed.kind === "app") {
      apps[parsed.name] = {};
    } else if (packages[parsed.name] === undefined) {
      packages[parsed.name] = { public: false };
    }
  }

  Object.assign(apps, plugin.apps);
  Object.assign(packages, plugin.packages);

  return mergeWorkspaceRegistries([{ apps, packages }]);
}

export function registryDirectoryPath(kind: "app" | "package", name: string): string {
  return `${kind === "app" ? "apps" : "packages"}/${name}`;
}

/**
 * Parse `apps` and `packages` object literals from a root `vite.config.ts`.
 * Bingo's file intake cannot execute the config. `defineWorkspaceConfig`
 * still stashes the same object for the checker and for `vp run bingo`.
 */
export function parseWorkspaceRegistrySource(source: string): WorkspaceRegistry {
  const body = extractCallObject(source, "defineWorkspaceConfig");
  if (!body) {
    return {};
  }

  const properties = readTopLevelProperties(body);
  const registry: WorkspaceRegistry = {};
  const appsLiteral = properties.get("apps");
  const packagesLiteral = properties.get("packages");

  if (appsLiteral !== undefined) {
    registry.apps = parseAppsLiteral(appsLiteral);
  }
  if (packagesLiteral !== undefined) {
    registry.packages = parsePackagesLiteral(packagesLiteral);
  }

  return assertWorkspaceRegistry(registry);
}

function parseAppsLiteral(literal: string): Record<string, WorkspaceAppEntry> {
  const source = requireObjectLiteral(literal, "apps");
  const apps: Record<string, WorkspaceAppEntry> = {};

  for (const [name, value] of readTopLevelProperties(source)) {
    assertRegistryName("apps", name);
    const trimmed = value.trim();
    if (trimmed !== "{}") {
      throw new Error(`apps.${name} must be {}. Apps have no options.`);
    }
    apps[name] = {};
  }

  return apps;
}

function parsePackagesLiteral(literal: string): Record<string, WorkspacePackageEntry> {
  const source = requireObjectLiteral(literal, "packages");
  const packages: Record<string, WorkspacePackageEntry> = {};

  for (const [name, value] of readTopLevelProperties(source)) {
    assertRegistryName("packages", name);
    const fields = readTopLevelProperties(requireObjectLiteral(value, `packages.${name}`));
    if (fields.size !== 1 || !fields.has("public")) {
      throw new Error(`packages.${name} must be { public: true } or { public: false }.`);
    }

    const flag = fields.get("public")?.trim();
    if (flag !== "true" && flag !== "false") {
      throw new Error(`packages.${name}.public must be true or false.`);
    }

    packages[name] = { public: flag === "true" };
  }

  return packages;
}

function requireObjectLiteral(literal: string, label: string): string {
  const trimmed = literal.trim();
  if (!trimmed.startsWith("{")) {
    throw new Error(
      `${label} must be an object literal in defineWorkspaceConfig so vp run bingo can read it.`,
    );
  }

  return trimmed;
}

function extractCallObject(source: string, callee: string): string | undefined {
  const match = new RegExp(`${callee}\\s*\\(\\s*\\{`).exec(source);
  if (!match) {
    return undefined;
  }

  const openBraceIndex = match.index + match[0].length - 1;
  return sliceBalanced(source, openBraceIndex, "{", "}");
}

function sliceBalanced(
  source: string,
  openIndex: number,
  open: string,
  close: string,
): string | undefined {
  let depth = 0;
  let quote: "'" | '"' | undefined;
  let escaped = false;
  let lineComment = false;
  let blockComment = false;

  for (let index = openIndex; index < source.length; index += 1) {
    const character = source[index];
    const next = source[index + 1];

    if (lineComment) {
      if (character === "\n") {
        lineComment = false;
      }
      continue;
    }

    if (blockComment) {
      if (character === "*" && next === "/") {
        blockComment = false;
        index += 1;
      }
      continue;
    }

    if (quote) {
      if (escaped) {
        escaped = false;
        continue;
      }
      if (character === "\\") {
        escaped = true;
        continue;
      }
      if (character === quote) {
        quote = undefined;
      }
      continue;
    }

    if (character === "/" && next === "/") {
      lineComment = true;
      index += 1;
      continue;
    }

    if (character === "/" && next === "*") {
      blockComment = true;
      index += 1;
      continue;
    }

    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }

    if (character === open) {
      depth += 1;
    } else if (character === close) {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openIndex, index + 1);
      }
    }
  }

  return undefined;
}

function readTopLevelProperties(objectLiteral: string): Map<string, string> {
  const body = objectLiteral.trim();
  if (!body.startsWith("{") || !body.endsWith("}")) {
    throw new Error(`Expected an object literal, received ${body.slice(0, 40)}.`);
  }

  const properties = new Map<string, string>();
  const source = body.slice(1, -1);
  let index = 0;

  while (index < source.length) {
    index = skipTrivia(source, index);
    if (index >= source.length) {
      break;
    }

    if (source[index] === ",") {
      index += 1;
      continue;
    }

    const key = readPropertyName(source, index);
    index = skipTrivia(source, key.end);
    if (source[index] !== ":") {
      throw new Error(`Expected ':' after ${key.name} in the workspace registry.`);
    }

    index = skipTrivia(source, index + 1);
    const value = readValue(source, index);
    properties.set(key.name, value.text);
    index = value.end;
  }

  return properties;
}

function skipTrivia(source: string, index: number): number {
  while (index < source.length) {
    const character = source[index];
    const next = source[index + 1];
    if (character === " " || character === "\n" || character === "\r" || character === "\t") {
      index += 1;
      continue;
    }
    if (character === "/" && next === "/") {
      index += 2;
      while (index < source.length && source[index] !== "\n") {
        index += 1;
      }
      continue;
    }
    if (character === "/" && next === "*") {
      index += 2;
      while (index < source.length && !(source[index] === "*" && source[index + 1] === "/")) {
        index += 1;
      }
      index += 2;
      continue;
    }
    break;
  }

  return index;
}

function readPropertyName(source: string, index: number): { end: number; name: string } {
  const character = source[index];
  if (character === "'" || character === '"') {
    const end = source.indexOf(character, index + 1);
    if (end === -1) {
      throw new Error("Unterminated registry key.");
    }
    return { name: source.slice(index + 1, end), end: end + 1 };
  }

  const match = /^[A-Za-z0-9._-]+/.exec(source.slice(index));
  if (!match) {
    throw new Error(
      `Invalid registry key near ${JSON.stringify(source.slice(index, index + 20))}.`,
    );
  }

  return { name: match[0], end: index + match[0].length };
}

function readValue(source: string, index: number): { end: number; text: string } {
  const character = source[index];
  if (character === "{") {
    const text = sliceBalanced(source, index, "{", "}");
    if (!text) {
      throw new Error("Unterminated object in the workspace registry.");
    }
    return { text, end: index + text.length };
  }

  if (character === "[") {
    const text = sliceBalanced(source, index, "[", "]");
    if (!text) {
      throw new Error("Unterminated array in the workspace registry.");
    }
    return { text, end: index + text.length };
  }

  if (character === "'" || character === '"') {
    let cursor = index + 1;
    while (cursor < source.length) {
      if (source[cursor] === "\\") {
        cursor += 2;
        continue;
      }
      if (source[cursor] === character) {
        return { text: source.slice(index, cursor + 1), end: cursor + 1 };
      }
      cursor += 1;
    }
    throw new Error("Unterminated string in the workspace registry.");
  }

  const match = /^[^,}\n]+/.exec(source.slice(index));
  const text = match?.[0]?.trim() ?? "";
  return { text, end: index + (match?.[0].length ?? 0) };
}
