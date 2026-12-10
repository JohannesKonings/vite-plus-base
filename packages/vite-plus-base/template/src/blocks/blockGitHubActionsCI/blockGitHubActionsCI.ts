import { z } from "zod";

import { base } from "../../base.ts";
import { blockRemoveFiles } from "../blockRemoveFiles/blockRemoveFiles.ts";
import { intakeFile } from "../intake/intakeFile.ts";
import { intakeFileAsJson } from "../intake/intakeFileAsJson.ts";
import { intakeWorkspaceBingo } from "../intake/intakeWorkspaceBingo.ts";
import { createPrepareAction } from "./actions/createPrepareAction.ts";
import { DEFAULT_SETUP_VP_VERSION } from "./constants.ts";
import { createCiReleaseDoc } from "./docs/createCiReleaseDoc.ts";
import { createGitHubActionsDoc } from "./docs/createGitHubActionsDoc.ts";
import {
  hasPublicPackage,
  registryFromOptionsOrSource,
  type WorkspaceRegistry,
} from "../../../../src/registry.ts";
import { detectPublishablePackages, type PackageManifest } from "./detectPublishablePackages.ts";
import { detectWorkspaceShape, type WorkspaceShape } from "../intake/detectWorkspaceShape.ts";
import { createCiWorkflow } from "./workflows/createCiWorkflow.ts";
import { createReleaseWorkflow } from "./workflows/createReleaseWorkflow.ts";
import {
  createProjectionsWorkflow,
  readProjectionsCommentScript,
  readProjectionsConfig,
} from "./workflows/createProjectionsWorkflow.ts";
import { createSemWorkflow, readSemCommentScript } from "./workflows/createSemWorkflow.ts";
import { withPreviously } from "../files/withPreviously.ts";

const zExtraJob = z.object({
  name: z.string(),
  if: z.string().optional(),
  steps: z.array(
    z.union([
      z.object({ run: z.string() }),
      z.object({ uses: z.string(), with: z.record(z.string(), z.string()).optional() }),
    ]),
  ),
});

function blockGitHubActionsCICreation({
  options,
  props,
}: {
  props: {
    emitRelease?: boolean;
    auth?: "oidc" | "token";
    npmEnvironment?: string;
    setupVpVersion?: string;
    extraJobs?: z.infer<typeof zExtraJob>[];
    existingCiWorkflow?: string;
    existingReleaseWorkflow?: string;
    workspaceShape?: WorkspaceShape;
    publishablePackages?: PackageManifest[];
    viteConfig?: string;
  };
  options: { workspaceRegistry?: WorkspaceRegistry };
}) {
  const setupVpVersion = props.setupVpVersion ?? DEFAULT_SETUP_VP_VERSION;
  const workspaceShape = props.workspaceShape ?? "single-package";
  const publishablePackages = props.publishablePackages ?? [];
  const changesetsRelease = hasPublicPackage(
    registryFromOptionsOrSource(options.workspaceRegistry, props.viteConfig),
  );
  const emitRelease = !changesetsRelease && (props.emitRelease ?? publishablePackages.length > 0);

  const prepareAction = createPrepareAction({ setupVpVersion });
  const ciWorkflow = createCiWorkflow({
    workspaceShape,
    extraJobs: props.extraJobs,
  });
  const releaseWorkflow = emitRelease
    ? createReleaseWorkflow({
        workspaceShape,
        publishablePackages,
        npmEnvironment: props.npmEnvironment,
      })
    : undefined;

  const workflowFiles: Record<string, string> = {
    "ci.yaml": withPreviously(ciWorkflow, ["ci.yml"], props.existingCiWorkflow),
    "projections.yaml": createProjectionsWorkflow(),
    "sem.yaml": createSemWorkflow(),
  };

  if (releaseWorkflow) {
    workflowFiles["release.yaml"] = withPreviously(
      releaseWorkflow,
      ["release.yml"],
      props.existingReleaseWorkflow,
    );
  }

  return {
    files: {
      ".github": {
        actions: {
          prepare: {
            "action.yaml": prepareAction,
          },
        },
        projections: {
          "github-actions-jobs.json": readProjectionsConfig("github-actions-jobs"),
          "typescript-public-api.json": readProjectionsConfig("typescript-public-api"),
          "workspace-dependencies.json": readProjectionsConfig("workspace-dependencies"),
        },
        scripts: {
          "projections-comment.mjs": readProjectionsCommentScript(),
          "sem-comment.mjs": readSemCommentScript(),
        },
        workflows: workflowFiles,
      },
      docs: {
        agents: {
          "github-actions.md": createGitHubActionsDoc(),
          ...(emitRelease ? { "ci-release.md": createCiReleaseDoc() } : {}),
        },
      },
    },
    suggestions: emitRelease
      ? [
          "Configure npm trusted publishing for each publishable package (see docs/agents/ci-release.md).",
        ]
      : [],
  };
}

export const blockGitHubActionsCI = base.createBlock({
  about: {
    name: "GitHub Actions CI",
  },
  props: {
    emitRelease: z.boolean().optional(),
    auth: z.enum(["oidc", "token"]).optional(),
    npmEnvironment: z.string().optional(),
    setupVpVersion: z.string().optional(),
    extraJobs: z.array(zExtraJob).optional(),
    existingCiWorkflow: z.string().optional(),
    existingReleaseWorkflow: z.string().optional(),
    workspaceShape: z.enum(["single-package", "package-workspace"]).optional(),
    publishablePackages: z
      .array(
        z.object({
          path: z.string(),
          name: z.string().optional(),
          private: z.boolean().optional(),
        }),
      )
      .optional(),
    viteConfig: z.string().optional(),
  },
  intake({ files }) {
    const packageData = intakeFileAsJson(files, ["package.json"]);
    if (!packageData) {
      return undefined;
    }

    const existingCi =
      intakeFile(files, [".github", "workflows", "ci.yaml"]) ??
      intakeFile(files, [".github", "workflows", "ci.yml"]);
    const existingRelease =
      intakeFile(files, [".github", "workflows", "release.yaml"]) ??
      intakeFile(files, [".github", "workflows", "release.yml"]);
    const workspaceBingo = intakeWorkspaceBingo(files);
    const blockConfig = workspaceBingo?.blockGitHubActionsCI;

    return {
      emitRelease: blockConfig?.emitRelease,
      auth: blockConfig?.auth,
      npmEnvironment: blockConfig?.npmEnvironment,
      existingCiWorkflow: existingCi?.[0],
      existingReleaseWorkflow: existingRelease?.[0],
      workspaceShape: detectWorkspaceShape(files),
      publishablePackages: detectPublishablePackages(files),
      viteConfig: intakeFile(files, ["vite.config.ts"])?.[0],
    };
  },
  produce(context) {
    return blockGitHubActionsCICreation(context);
  },
  transition(context) {
    return {
      ...blockGitHubActionsCICreation(context),
      extensions: [
        blockRemoveFiles({
          files: [
            ".circleci",
            ".github/workflows/ci.yml",
            ".github/workflows/release.yml",
            "travis.yaml",
            "travis.yml",
          ],
        }),
      ],
    };
  },
});
