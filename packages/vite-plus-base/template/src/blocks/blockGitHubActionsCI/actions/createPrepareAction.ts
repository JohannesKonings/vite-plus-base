/**
 * PROTOTYPE — composite prepare action (#8 adopt, setup-vp not pnpm/setup-node).
 *
 * Generated: .github/actions/prepare/action.yaml
 * Steps: voidzero-dev/setup-vp (run-install: false) — no separate vp install here;
 * workflows run `vp install --frozen-lockfile` after prepare so install happens once per job.
 */
import { formatWorkflowYaml } from "../../files/formatWorkflowYaml.ts";
import { formatPinnedUses, PINNED_ACTIONS } from "./pinnedActions.ts";

export function createPrepareAction({ setupVpVersion }: { setupVpVersion: string }) {
  const pin = PINNED_ACTIONS["voidzero-dev/setup-vp"];
  const uses =
    setupVpVersion === pin.version
      ? formatPinnedUses("voidzero-dev/setup-vp")
      : `voidzero-dev/setup-vp@${setupVpVersion}`;

  return formatWorkflowYaml({
    description: "Prepares the repo for CI and release jobs",
    name: "Prepare",
    runs: {
      using: "composite",
      steps: [
        {
          uses,
          with: {
            cache: "true",
            "run-install": "false",
          },
        },
      ],
    },
  });
}
