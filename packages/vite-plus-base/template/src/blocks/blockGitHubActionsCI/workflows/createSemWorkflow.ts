/**
 * Entity-level PR comment. One sticky sem comment per pull request.
 * Fork pull requests are skipped: the default token cannot write comments.
 * The comment step continues on error so a comment failure does not fail the pull request.
 *
 * The sem action always posts its own markdown table. This workflow installs that
 * pinned release and renders the comment from `sem diff --format json`.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { formatWorkflowYaml } from "../../files/formatWorkflowYaml.ts";
import { PINNED_ACTIONS } from "../actions/pinnedActions.ts";
import { resolveUses } from "../actions/resolveUses.ts";
import { DEFAULT_RUNNER } from "../constants.ts";

export function semCommentScriptCandidates(moduleUrl: string): string[] {
  const moduleDir = dirname(fileURLToPath(moduleUrl));
  return [
    join(moduleDir, "sem-comment.mjs"),
    join(
      moduleDir,
      "..",
      "template",
      "src",
      "blocks",
      "blockGitHubActionsCI",
      "workflows",
      "sem-comment.mjs",
    ),
  ];
}

export function readSemCommentScript(moduleUrl = import.meta.url): string {
  const found = semCommentScriptCandidates(moduleUrl).find((candidate) => existsSync(candidate));
  if (!found) {
    throw new Error(`sem-comment.mjs not found from ${moduleUrl}`);
  }
  return readFileSync(found, "utf8");
}

export function createSemWorkflow() {
  const pin = PINNED_ACTIONS["Ataraxy-Labs/sem/action"];

  return formatWorkflowYaml({
    name: "sem",
    on: {
      pull_request: {
        types: ["opened", "synchronize", "reopened"],
      },
    },
    concurrency: {
      group: "sem-${{ github.event.pull_request.number }}",
      "cancel-in-progress": true,
    },
    permissions: {
      contents: "read",
      "pull-requests": "write",
    },
    jobs: {
      "entity-diff": {
        name: "Entity diff",
        if: "github.event.pull_request.head.repo.fork == false",
        "runs-on": DEFAULT_RUNNER,
        steps: [
          {
            uses: resolveUses("actions/checkout"),
            with: { "fetch-depth": "0" },
          },
          {
            name: "Entity diff comment",
            env: {
              GH_TOKEN: "${{ github.token }}",
              BASE_SHA: "${{ github.event.pull_request.base.sha }}",
              HEAD_SHA: "${{ github.event.pull_request.head.sha }}",
              REPO: "${{ github.repository }}",
              PR: "${{ github.event.pull_request.number }}",
              SEM_VERSION: pin.version,
              SEM_COMMIT: pin.sha,
            },
            run: "node .github/scripts/sem-comment.mjs",
            "continue-on-error": true,
          },
        ],
      },
    },
  });
}
