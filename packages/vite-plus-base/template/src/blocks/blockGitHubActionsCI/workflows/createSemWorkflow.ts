/**
 * Entity-level PR comment. One sticky sem comment per pull request.
 * Fork pull requests are skipped: the default token cannot write comments.
 * The sem step continues on error so a comment failure does not fail the pull request.
 */
import { formatWorkflowYaml } from "../../files/formatWorkflowYaml.ts";
import { formatPinnedUses, PINNED_ACTIONS } from "../actions/pinnedActions.ts";
import { resolveUses } from "../actions/resolveUses.ts";
import { DEFAULT_RUNNER } from "../constants.ts";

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
          { uses: resolveUses("actions/checkout") },
          {
            uses: formatPinnedUses("Ataraxy-Labs/sem/action"),
            with: {
              "sem-version": pin.version,
            },
            "continue-on-error": true,
          },
        ],
      },
    },
  });
}
