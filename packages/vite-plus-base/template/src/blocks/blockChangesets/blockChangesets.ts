import { z } from "zod";

import {
  hasPublicPackage,
  registryFromOptionsOrSource,
  type WorkspaceRegistry,
} from "../../../../src/registry.ts";
import { base } from "../../base.ts";
import { blockPackageJson } from "../blockPackageJson/blockPackageJson.ts";
import { intakeFile } from "../intake/intakeFile.ts";
import { intakeFileAsJson } from "../intake/intakeFileAsJson.ts";
import { intakeWorkspaceBingo } from "../intake/intakeWorkspaceBingo.ts";
import { detectWorkspaceShape, type WorkspaceShape } from "../intake/detectWorkspaceShape.ts";
import {
  CHANGESETS_CLI_PACKAGE,
  CHANGESETS_CLI_RANGE,
  CHANGESET_SCRIPTS,
  createChangesetCheckWorkflow,
  createChangesetsCiReleaseDoc,
  createChangesetsConfig,
  createChangesetsDoc,
  createChangesetsReadme,
  createChangesetsReleaseWorkflow,
} from "./changesetsFiles.ts";

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies", "optionalDependencies"] as const;

function dependencyRecord(packageData: Record<string, unknown> | undefined, field: string) {
  const value = packageData?.[field];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, string>;
}

function repoUsesCatalog(
  packageData: Record<string, unknown> | undefined,
  workspaceYaml: string | undefined,
) {
  if (workspaceYaml && /^catalogs?:/m.test(workspaceYaml)) {
    return true;
  }

  return DEPENDENCY_FIELDS.some((field) => {
    const dependencies = dependencyRecord(packageData, field);
    return Object.values(dependencies ?? {}).some(
      (specifier) => typeof specifier === "string" && specifier.startsWith("catalog:"),
    );
  });
}

function catalogNameFromSpecifier(specifier: string | undefined) {
  if (!specifier?.startsWith("catalog:")) {
    return undefined;
  }

  const name = specifier.slice("catalog:".length);
  return name.length > 0 ? name : "default";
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

function collectPackageNames(files: Record<string, unknown>): Record<string, string> {
  const names: Record<string, string> = {};

  function walk(node: unknown, prefix: string) {
    if (!node || typeof node !== "object" || Array.isArray(node)) {
      return;
    }

    for (const [key, value] of Object.entries(node)) {
      const next = prefix ? `${prefix}/${key}` : key;
      if (key === "package.json") {
        const contents = fileContents(value);
        if (!contents) {
          continue;
        }
        try {
          const name = (JSON.parse(contents) as { name?: unknown }).name;
          if (typeof name === "string" && prefix) {
            names[prefix] = name;
          }
        } catch {
          // Skip invalid manifests. check-packages reports a missing package.json.
        }
        continue;
      }
      walk(value, next);
    }
  }

  walk(files, "");
  return names;
}

function ignoredPackageNames(registry: WorkspaceRegistry, packageNames: Record<string, string>) {
  const ignored: string[] = [];

  for (const name of Object.keys(registry.apps ?? {})) {
    const packageName = packageNames[`apps/${name}`];
    if (packageName) {
      ignored.push(packageName);
    }
  }

  for (const [name, entry] of Object.entries(registry.packages ?? {})) {
    if (entry.public) {
      continue;
    }
    const packageName = packageNames[`packages/${name}`];
    if (packageName) {
      ignored.push(packageName);
    }
  }

  return [...new Set(ignored)].sort();
}

function changesetsPackageJsonAddon(input: {
  active: boolean;
  packageData: Record<string, unknown> | undefined;
  useCatalog: boolean;
}) {
  if (!input.active) {
    return blockPackageJson({
      properties: {
        existingPackage: input.packageData,
        removeDependencies: [CHANGESETS_CLI_PACKAGE],
        removeScripts: Object.keys(CHANGESET_SCRIPTS),
      },
    });
  }

  const existing = dependencyRecord(input.packageData, "devDependencies")?.[CHANGESETS_CLI_PACKAGE];
  const catalog = catalogNameFromSpecifier(existing);
  const writeCatalog = catalog !== undefined || (existing === undefined && input.useCatalog);

  return blockPackageJson({
    properties: {
      existingPackage: input.packageData,
      devDependencies: {
        [CHANGESETS_CLI_PACKAGE]: existing ?? (writeCatalog ? "catalog:" : CHANGESETS_CLI_RANGE),
      },
      catalogPins: writeCatalog
        ? [
            {
              catalog: catalog ?? "default",
              create: true,
              name: CHANGESETS_CLI_PACKAGE,
              version: CHANGESETS_CLI_RANGE,
            },
          ]
        : [],
      extraScripts: { ...CHANGESET_SCRIPTS },
    },
  });
}

function blockChangesetsCreation({
  options,
  props,
  cleanup,
}: {
  options: { workspaceRegistry?: WorkspaceRegistry };
  props: {
    packageData?: Record<string, unknown>;
    packageNames?: Record<string, string>;
    viteConfig?: string;
    workspaceShape?: WorkspaceShape;
    useCatalog?: boolean;
    auth?: "oidc" | "token";
    npmEnvironment?: string;
  };
  cleanup: boolean;
}) {
  const registry = registryFromOptionsOrSource(options.workspaceRegistry, props.viteConfig);
  const active = hasPublicPackage(registry);
  const packageData = props.packageData;

  if (!active) {
    return {
      extensions: [
        changesetsPackageJsonAddon({
          active: false,
          packageData,
          useCatalog: props.useCatalog === true,
        }),
      ],
      ...(cleanup
        ? {
            scripts: [
              {
                phase: 2,
                commands: [
                  "rm -f .github/workflows/changeset.yaml .changeset/config.json .changeset/README.md",
                ],
                silent: true,
              },
            ],
          }
        : {}),
    };
  }

  const ignore = ignoredPackageNames(registry, props.packageNames ?? {});

  return {
    extensions: [
      changesetsPackageJsonAddon({
        active: true,
        packageData,
        useCatalog: props.useCatalog === true,
      }),
    ],
    files: {
      ".changeset": {
        "config.json": createChangesetsConfig(ignore),
        "README.md": createChangesetsReadme(),
      },
      ".github": {
        workflows: {
          "release.yaml": createChangesetsReleaseWorkflow({
            workspaceShape: props.workspaceShape ?? "single-package",
            auth: props.auth,
            npmEnvironment: props.npmEnvironment,
          }),
          "changeset.yaml": createChangesetCheckWorkflow(),
        },
      },
      docs: {
        agents: {
          "changesets.md": createChangesetsDoc(),
          "ci-release.md": createChangesetsCiReleaseDoc(),
        },
      },
    },
    suggestions: [
      "Changesets will open a Version Packages pull request on push to main. Enable Actions to create pull requests.",
    ],
  };
}

export const blockChangesets = base.createBlock({
  about: {
    name: "Changesets",
  },
  props: {
    packageData: z.record(z.string(), z.unknown()).optional(),
    packageNames: z.record(z.string(), z.string()).optional(),
    viteConfig: z.string().optional(),
    workspaceShape: z.enum(["single-package", "package-workspace"]).optional(),
    useCatalog: z.boolean().optional(),
    auth: z.enum(["oidc", "token"]).optional(),
    npmEnvironment: z.string().optional(),
  },
  intake({ files }) {
    const packageData = intakeFileAsJson(files, ["package.json"]);
    const workspaceYaml = intakeFile(files, ["pnpm-workspace.yaml"])?.[0];
    const viteConfig = intakeFile(files, ["vite.config.ts"])?.[0];
    const bingo = intakeWorkspaceBingo(files);
    const auth = bingo?.blockGitHubActionsCI?.auth;

    return {
      packageData,
      packageNames: collectPackageNames(files),
      viteConfig,
      workspaceShape: detectWorkspaceShape(files),
      useCatalog: repoUsesCatalog(packageData, workspaceYaml),
      auth,
      npmEnvironment: bingo?.blockGitHubActionsCI?.npmEnvironment,
    };
  },
  produce(context) {
    return blockChangesetsCreation({ ...context, cleanup: false });
  },
  transition(context) {
    return blockChangesetsCreation({ ...context, cleanup: true });
  },
});
