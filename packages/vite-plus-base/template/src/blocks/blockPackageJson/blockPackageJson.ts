import { z } from "zod";

import { blockPackageJsonConfigSchema } from "../../../../src/workspace-config.ts";
import { base } from "../../base.ts";
import { detectWorkspaceShape, type WorkspaceShape } from "../intake/detectWorkspaceShape.ts";
import { intakeFile } from "../intake/intakeFile.ts";
import { intakeFileAsJson } from "../intake/intakeFileAsJson.ts";
import { intakeWorkspaceBingo } from "../intake/intakeWorkspaceBingo.ts";
import { dependencyOwner } from "./dependency-owner.ts";
import {
  createManifest,
  formatManifest,
  MANIFEST_DIRECTORY,
  MANIFEST_FILE,
  type DependencyDeclaration,
} from "./manifest.ts";
import { formatMinimalPnpmWorkspaceYaml, mergePnpmWorkspaceYaml } from "./pnpm-workspace.ts";
import {
  defaultDevEngines,
  defaultEngines,
  devDependencyAdditions,
  formatPackageJson,
  mergeDevDependencies,
} from "./package-json.ts";

const dependencyDeclarationSchema = z.object({
  name: z.string(),
  range: z.string(),
  owner: z.string(),
  enforced: z.boolean(),
});

const packageJsonProperties = blockPackageJsonConfigSchema
  .partial()
  .extend({
    devDependencies: z.record(z.string(), z.string()).optional(),
    enforcedDevDependencies: z.array(z.string()).optional(),
    dependencyDeclarations: z.array(dependencyDeclarationSchema).optional(),
    existingPackage: z.record(z.string(), z.unknown()).optional(),
    existingPnpmWorkspace: z.string().optional(),
    workspaceShape: z.enum(["single-package", "package-workspace"]).optional(),
  })
  .default({});

function createPnpmWorkspaceYaml(workspaceShape: WorkspaceShape, existingPnpmWorkspace?: string) {
  if (workspaceShape === "package-workspace" && existingPnpmWorkspace) {
    return mergePnpmWorkspaceYaml(existingPnpmWorkspace);
  }

  return formatMinimalPnpmWorkspaceYaml();
}

function stringRecord(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  const record: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") {
      record[key] = entry;
    }
  }

  return record;
}

export const blockPackageJsonBlock = base.createBlock({
  about: {
    name: "Package JSON",
  },
  props: {
    properties: packageJsonProperties,
  },
  intake({ files }) {
    const packageData = intakeFileAsJson(files, ["package.json"]);
    const workspaceBingo = intakeWorkspaceBingo(files);
    const blockConfig = workspaceBingo?.blockPackageJson;
    const existingPnpmWorkspace = intakeFile(files, ["pnpm-workspace.yaml"]);

    if (!packageData && !blockConfig) {
      return undefined;
    }

    return {
      properties: {
        ...blockConfig,
        ...(packageData ? { existingPackage: packageData } : {}),
        ...(existingPnpmWorkspace ? { existingPnpmWorkspace: existingPnpmWorkspace[0] } : {}),
        workspaceShape: detectWorkspaceShape(files),
      },
    };
  },
  produce({ props, options }) {
    const existingPackage =
      (props.properties.existingPackage as Record<string, unknown> | undefined) ??
      options.packageData;
    const packageData = { ...existingPackage };
    const name = props.properties.name ?? options.name;
    const existingDevDependencies = stringRecord(packageData.devDependencies);
    const existingDependencies = stringRecord(packageData.dependencies);
    const declarations = props.properties.dependencyDeclarations ?? [];
    const enforced = declarations
      .filter((declaration) => declaration.enforced)
      .map((declaration) => declaration.name);
    const devDependencies = mergeDevDependencies(
      existingDevDependencies,
      devDependencyAdditions(props.properties.devDependencies, existingDependencies, enforced),
      enforced,
    );

    const workspaceShape = props.properties.workspaceShape ?? "single-package";
    const existingPnpmWorkspace = props.properties.existingPnpmWorkspace;

    return {
      files: {
        "package.json": formatPackageJson(packageData, {
          name,
          devDependencies,
          devEngines: defaultDevEngines,
          engines: defaultEngines,
        }),
        "pnpm-workspace.yaml": createPnpmWorkspaceYaml(workspaceShape, existingPnpmWorkspace),
        [MANIFEST_DIRECTORY]: {
          [MANIFEST_FILE]: formatManifest(
            createManifest(declarations, existingDependencies, existingDevDependencies),
          ),
        },
      },
      scripts: [{ phase: 0, commands: ["vp install"] }],
    };
  },
});

type PackageJsonExtensionProps = Parameters<typeof blockPackageJsonBlock>[0];

function withOwnerDeclarations(props: PackageJsonExtensionProps): PackageJsonExtensionProps {
  const owner = dependencyOwner.getStore();
  const devDependencies = props.properties?.devDependencies;
  if (!owner || !devDependencies) {
    return props;
  }

  const enforced = new Set(props.properties?.enforcedDevDependencies ?? []);
  const stamped: DependencyDeclaration[] = Object.entries(devDependencies).map(([name, range]) => ({
    name,
    range,
    owner,
    enforced: enforced.has(name),
  }));

  return {
    ...props,
    properties: {
      ...props.properties,
      dependencyDeclarations: [...(props.properties?.dependencyDeclarations ?? []), ...stamped],
    },
  };
}

/**
 * Extension helper toolbox blocks call. The preset runs `blockPackageJsonBlock`;
 * this wrapper records the producing block on each declared dependency, then
 * returns an extension for that same block.
 */
export function blockPackageJson(
  props: PackageJsonExtensionProps,
): ReturnType<typeof blockPackageJsonBlock> {
  return blockPackageJsonBlock(withOwnerDeclarations(props));
}
