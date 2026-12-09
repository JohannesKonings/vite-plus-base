import { z } from "zod";

import { blockPackageJsonConfigSchema } from "../../../../src/workspace-config.ts";
import { base } from "../../base.ts";
import { checksAgentDoc } from "../checksDoc.ts";
import { detectWorkspaceShape, type WorkspaceShape } from "../intake/detectWorkspaceShape.ts";
import { intakeFile } from "../intake/intakeFile.ts";
import { intakeFileAsJson } from "../intake/intakeFileAsJson.ts";
import { intakeWorkspaceBingo } from "../intake/intakeWorkspaceBingo.ts";
import {
  applyCatalogPins,
  formatMinimalPnpmWorkspaceYaml,
  mergePnpmWorkspaceYaml,
} from "./pnpm-workspace.ts";
import {
  applyDeclaredDevDependencies,
  defaultDevEngines,
  defaultEngines,
  formatPackageJson,
  mergeDevDependencies,
  workspaceHasPackageCheckAll,
} from "./package-json.ts";

const packageJsonProperties = blockPackageJsonConfigSchema
  .partial()
  .extend({
    catalogPins: z
      .array(
        z.object({
          catalog: z.string(),
          create: z.boolean(),
          name: z.string(),
          version: z.string(),
        }),
      )
      .optional(),
    devDependencies: z.record(z.string(), z.string()).optional(),
    existingPackage: z.record(z.string(), z.unknown()).optional(),
    packageOnly: z.boolean().optional(),
    packageCheckAll: z.boolean().optional(),
    extraScripts: z.record(z.string(), z.string()).optional(),
    removeScripts: z.array(z.string()).optional(),
    existingPnpmWorkspace: z.string().optional(),
    removeDependencies: z.array(z.string()).optional(),
    workspaceShape: z.enum(["single-package", "package-workspace"]).optional(),
  })
  .default({});

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

function omitDependencyNames(manifest: Record<string, unknown>, names: string[]) {
  if (names.length === 0) {
    return manifest;
  }

  const next = { ...manifest };
  for (const field of DEPENDENCY_FIELDS) {
    const value = next[field];
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      continue;
    }

    const dependencies = { ...(value as Record<string, string>) };
    let changed = false;
    for (const name of names) {
      if (name in dependencies) {
        delete dependencies[name];
        changed = true;
      }
    }

    if (!changed) {
      continue;
    }

    if (Object.keys(dependencies).length === 0) {
      delete next[field];
    } else {
      next[field] = dependencies;
    }
  }

  return next;
}

function omitRecord(record: Record<string, string> | undefined, names: string[]) {
  if (!record || names.length === 0) {
    return record;
  }

  const next = { ...record };
  for (const name of names) {
    delete next[name];
  }
  return next;
}

function createPnpmWorkspaceYaml(
  workspaceShape: WorkspaceShape,
  existingPnpmWorkspace: string | undefined,
  pluginPackages: readonly string[] | undefined,
) {
  if (workspaceShape === "package-workspace" && existingPnpmWorkspace) {
    return mergePnpmWorkspaceYaml(existingPnpmWorkspace, pluginPackages);
  }

  return formatMinimalPnpmWorkspaceYaml(pluginPackages);
}

export const blockPackageJson = base.createBlock({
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
        packageCheckAll: workspaceHasPackageCheckAll(files),
        workspaceShape: detectWorkspaceShape(files),
      },
    };
  },
  produce({ props, options }) {
    const removeDependencies = props.properties.removeDependencies ?? [];
    const existingPackage = omitDependencyNames(
      {
        ...((props.properties.existingPackage as Record<string, unknown> | undefined) ??
          options.packageData),
      },
      removeDependencies,
    );
    const name = props.properties.name ?? options.name;
    const ownedNames = new Set<string>([
      ...Object.keys((existingPackage.dependencies as Record<string, string> | undefined) ?? {}),
      ...Object.keys((existingPackage.devDependencies as Record<string, string> | undefined) ?? {}),
    ]);
    const declared = props.properties.devDependencies;
    const devDependencies = mergeDevDependencies(
      existingPackage.devDependencies as Record<string, string> | undefined,
      omitRecord(
        declared,
        removeDependencies.filter((name) => declared?.[name] === undefined),
      ),
      ownedNames,
    );

    if (props.properties.packageOnly) {
      return {
        files: {
          "package.json": applyDeclaredDevDependencies(existingPackage, devDependencies),
        },
      };
    }

    const workspaceShape = props.properties.workspaceShape ?? "single-package";
    const existingPnpmWorkspace = props.properties.existingPnpmWorkspace;

    return {
      files: {
        "package.json": formatPackageJson(existingPackage, {
          name,
          devDependencies,
          devEngines: defaultDevEngines,
          engines: defaultEngines,
          packageCheckAll: props.properties.packageCheckAll,
          extraScripts: props.properties.extraScripts,
          removeScripts: props.properties.removeScripts,
        }),
        "pnpm-workspace.yaml": applyCatalogPins(
          createPnpmWorkspaceYaml(workspaceShape, existingPnpmWorkspace, options.pluginPackages),
          props.properties.catalogPins,
        ),
        docs: {
          agents: {
            "checks.md": checksAgentDoc,
          },
        },
      },
      scripts: [{ phase: 0, commands: ["vp install"] }],
    };
  },
});
