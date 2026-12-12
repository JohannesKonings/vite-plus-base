/**
 * Projection-level PR comment. One sticky projections comment per pull request.
 * Fork pull requests are skipped: the default token cannot write comments.
 * Prepare, install, and the comment step continue on error so none of them fail the pull request.
 *
 * The upstream action posts its own summary. This workflow installs the pinned
 * `gh-projections-linux-*` release and renders the comment from
 * `projections compare <base>...<head> -p <id> --definition head --json`.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { formatWorkflowYaml } from "../../files/formatWorkflowYaml.ts";
import { PINNED_ACTIONS, PROJECTIONS_LINUX_SHA256 } from "../actions/pinnedActions.ts";
import { resolveUses } from "../actions/resolveUses.ts";
import { DEFAULT_RUNNER } from "../constants.ts";

const PROJECTION_CONFIGS = [
  "typescript-public-api",
  "workspace-dependencies",
  "github-actions-jobs",
] as const;

export function projectionsCommentScriptCandidates(moduleUrl: string): string[] {
  const moduleDir = dirname(fileURLToPath(moduleUrl));
  return [
    join(moduleDir, "projections-comment.mjs"),
    join(
      moduleDir,
      "..",
      "template",
      "src",
      "blocks",
      "blockGitHubActionsCI",
      "workflows",
      "projections-comment.mjs",
    ),
  ];
}

export function projectionsConfigDirCandidates(moduleUrl: string): string[] {
  const moduleDir = dirname(fileURLToPath(moduleUrl));
  return [
    join(moduleDir, "..", "projections"),
    join(moduleDir, "..", "template", "src", "blocks", "blockGitHubActionsCI", "projections"),
  ];
}

export function readProjectionsCommentScript(moduleUrl = import.meta.url): string {
  const found = projectionsCommentScriptCandidates(moduleUrl).find((candidate) =>
    existsSync(candidate),
  );
  if (!found) {
    throw new Error(`projections-comment.mjs not found from ${moduleUrl}`);
  }
  return readFileSync(found, "utf8");
}

export function readProjectionsConfig(
  id: (typeof PROJECTION_CONFIGS)[number],
  moduleUrl = import.meta.url,
): string {
  const directory = projectionsConfigDirCandidates(moduleUrl).find((candidate) =>
    existsSync(join(candidate, `${id}.json`)),
  );
  if (!directory) {
    throw new Error(`${id}.json not found from ${moduleUrl}`);
  }
  return readFileSync(join(directory, `${id}.json`), "utf8");
}

export function createProjectionsWorkflow() {
  const pin = PINNED_ACTIONS["githubnext/projections"];

  return formatWorkflowYaml({
    name: "projections",
    on: {
      pull_request: {
        types: ["opened", "synchronize", "reopened"],
      },
    },
    concurrency: {
      group: "projections-${{ github.event.pull_request.number }}",
      "cancel-in-progress": true,
    },
    permissions: {
      contents: "read",
      "pull-requests": "write",
    },
    jobs: {
      "projection-diff": {
        name: "Projection diff",
        if: "github.event.pull_request.head.repo.fork == false",
        "runs-on": DEFAULT_RUNNER,
        steps: [
          {
            uses: resolveUses("actions/checkout"),
            with: { "fetch-depth": "0" },
          },
          {
            name: "Prepare toolchain",
            uses: "./.github/actions/prepare",
            "continue-on-error": true,
          },
          {
            name: "Install dependencies",
            run: "vp install --frozen-lockfile",
            "continue-on-error": true,
          },
          {
            name: "Projection diff comment",
            env: {
              GH_TOKEN: "${{ github.token }}",
              BASE_SHA: "${{ github.event.pull_request.base.sha }}",
              HEAD_SHA: "${{ github.event.pull_request.head.sha }}",
              REPO: "${{ github.repository }}",
              PR: "${{ github.event.pull_request.number }}",
              PROJECTIONS_VERSION: pin.version,
              PROJECTIONS_COMMIT: pin.sha,
              PROJECTIONS_SHA256_AMD64: PROJECTIONS_LINUX_SHA256.amd64,
              PROJECTIONS_SHA256_ARM64: PROJECTIONS_LINUX_SHA256.arm64,
            },
            run: "node .github/scripts/projections-comment.mjs",
            "continue-on-error": true,
          },
        ],
      },
    },
  });
}
