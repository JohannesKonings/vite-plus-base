import path from "node:path";

import { createBase } from "bingo-stratum";
import { z } from "zod";

import { parseWorkspaceRegistrySource, workspaceRegistrySchema } from "../../src/registry.ts";
import { intakeFile } from "./blocks/intake/intakeFile.ts";
import { intakeFileAsJson } from "./blocks/intake/intakeFileAsJson.ts";
import { intakeWorkspaceBingo } from "./blocks/intake/intakeWorkspaceBingo.ts";

const packageDataSchema = z.record(z.string(), z.unknown()).optional();
const glossaryMapSchema = z
  .record(
    z.string(),
    z.object({
      glossary: z.string(),
      adr: z.string().optional(),
      summary: z.string().optional(),
    }),
  )
  .optional();

export const base = createBase({
  options: {
    directory: z.string().optional().describe("Project directory"),
    name: z.string().describe("Package name from package.json or project directory"),
    packageData: packageDataSchema.describe("Existing package.json data"),
    glossaryMap: glossaryMapSchema.describe(
      "Per-context glossary map from vite.config.ts bingo.blockAgentSkills",
    ),
    pluginPackages: z
      .array(z.string())
      .optional()
      .describe(
        "Plugin package names configured in this repository. The bingo runner derives them from <package>/vite-plus-base imports.",
      ),
    workspaceRegistry: workspaceRegistrySchema
      .optional()
      .describe(
        "Merged apps and packages registry. The bingo runner passes plugin entries, then the root defineWorkspaceConfig entries.",
      ),
  },
  prepare({ files, options }) {
    const packageData = files ? intakeFileAsJson(files, ["package.json"]) : undefined;
    const workspaceBingo = files ? intakeWorkspaceBingo(files) : undefined;
    const nameFromPackage =
      packageData && typeof packageData.name === "string" ? packageData.name : undefined;
    const directory = options.directory ?? ".";
    const nameFromDirectory = path.basename(path.resolve(directory));
    const viteConfig = files ? intakeFile(files, ["vite.config.ts"])?.[0] : undefined;

    return {
      packageData,
      name: options.name ?? nameFromPackage ?? nameFromDirectory,
      glossaryMap: options.glossaryMap ?? workspaceBingo?.blockAgentSkills?.glossaryMap,
      pluginPackages: options.pluginPackages,
      workspaceRegistry:
        options.workspaceRegistry ?? (viteConfig ? parseWorkspaceRegistrySource(viteConfig) : {}),
    };
  },
});
