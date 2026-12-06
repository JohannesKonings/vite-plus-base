import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

export type CreatePluginChoice = {
  name: string;
  description: string;
};

type CreateManifest = {
  createConfig?: {
    plugins?: unknown;
  };
};

/** Choices for the setup multiselect. An empty list means "ask for package names". */
export function readCreatePluginChoices(manifest: CreateManifest): CreatePluginChoice[] {
  const plugins = manifest.createConfig?.plugins;
  if (plugins === undefined) {
    return [];
  }

  if (!Array.isArray(plugins)) {
    throw new Error("@jaykingson/create createConfig.plugins must be an array.");
  }

  return plugins.map((entry, index) => {
    if (!entry || typeof entry !== "object") {
      throw new Error(`@jaykingson/create plugin entry ${index} must be an object.`);
    }

    const choice = entry as { name?: unknown; description?: unknown };
    if (typeof choice.name !== "string" || choice.name.trim().length === 0) {
      throw new Error(`@jaykingson/create plugin entry ${index} needs a package name.`);
    }

    if (typeof choice.description !== "string") {
      throw new Error(`@jaykingson/create plugin entry ${index} needs a description.`);
    }

    return { name: choice.name, description: choice.description };
  });
}

/**
 * Read `createConfig.plugins` from `@jaykingson/create`.
 * Missing package or a thrown resolve returns no choices, and setup asks for
 * package names instead.
 */
export async function loadCreatePluginChoices(
  fromDirectory = process.cwd(),
): Promise<CreatePluginChoice[]> {
  const parents = [import.meta.url, path.join(path.resolve(fromDirectory), "package.json")];
  let invalid: Error | undefined;

  for (const parent of parents) {
    try {
      const manifestPath = createRequire(parent).resolve("@jaykingson/create/package.json");
      const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as CreateManifest;
      return readCreatePluginChoices(manifest);
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("@jaykingson/create")) {
        invalid = error;
      }
    }
  }

  if (invalid) {
    throw invalid;
  }

  return [];
}
