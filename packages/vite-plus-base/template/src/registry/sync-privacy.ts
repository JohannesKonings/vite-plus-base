import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { registryDirectoryPath, type WorkspaceRegistry } from "../../../src/registry.ts";

/**
 * Sets `private` from the registry. Public packages omit it.
 * Apps and non-public packages set `"private": true`.
 */
export async function syncRegistryPrivacy(
  root: string,
  registry: WorkspaceRegistry,
): Promise<void> {
  const entries: Array<{ directory: string; isPublic: boolean }> = [
    ...Object.keys(registry.apps ?? {}).map((name) => ({
      directory: registryDirectoryPath("app", name),
      isPublic: false,
    })),
    ...Object.entries(registry.packages ?? {}).map(([name, entry]) => ({
      directory: registryDirectoryPath("package", name),
      isPublic: entry.public === true,
    })),
  ];

  for (const entry of entries) {
    const manifestPath = path.join(root, entry.directory, "package.json");
    let source: string;
    try {
      source = await readFile(manifestPath, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        continue;
      }
      throw error;
    }

    const next = entry.isPublic ? withoutPrivate(source) : withPrivate(source);
    if (next !== source) {
      await writeFile(manifestPath, next);
    }
  }
}

export function withPrivate(source: string): string {
  if (/"private"\s*:\s*true\b/.test(source)) {
    return source;
  }

  if (/"private"\s*:\s*false\b/.test(source)) {
    return source.replace(/"private"\s*:\s*false\b/, '"private": true');
  }

  if (source.startsWith("{\n")) {
    return source.replace("{\n", '{\n  "private": true,\n');
  }

  if (source.startsWith("{")) {
    return source.replace("{", '{ "private": true,');
  }

  return source;
}

export function withoutPrivate(source: string): string {
  if (!/"private"\s*:/.test(source)) {
    return source;
  }

  const withoutLine = source.replace(/\n[ \t]*"private"[ \t]*:[ \t]*(?:true|false)[ \t]*,?/, "");
  const withoutInline = withoutLine.replace(
    /[ \t]*,?[ \t]*"private"[ \t]*:[ \t]*(?:true|false)[ \t]*,?/,
    "",
  );
  return withoutInline.replace(/,([ \t]*\n?[ \t]*[}\]])/g, "$1");
}
