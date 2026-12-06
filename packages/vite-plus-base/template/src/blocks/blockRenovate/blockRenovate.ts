import { releaseAgeExcludePackages } from "../../../../src/plugin.ts";
import { base } from "../../base.ts";
import { MINIMUM_RELEASE_AGE_RENOVATE } from "../../constants/minimumReleaseAge.ts";
import { GITHUB_ACTIONS_PIN_POLICY } from "../blockGitHubActionsCI/actions/pinnedActions.ts";

const RUNNER_IMAGE_PIN_POLICY =
  "Runner images (runs-on) are pinned by vite-plus-base to an explicit image. Renovate does not bump github-runners.";

function commentLines(text: string) {
  return text
    .split(". ")
    .filter((sentence) => sentence.length > 0)
    .map((sentence) => `      // ${sentence.endsWith(".") ? sentence : `${sentence}.`}`)
    .join("\n");
}

function createRenovateJson(pluginPackages?: readonly string[]) {
  const packages = releaseAgeExcludePackages(pluginPackages);
  const json =
    JSON.stringify(
      {
        $schema: "https://docs.renovatebot.com/renovate-schema.json",
        extends: ["config:recommended", "group:vitePlus"],
        minimumReleaseAge: MINIMUM_RELEASE_AGE_RENOVATE,
        packageRules: [
          {
            description: `Allow immediate updates for ${packages.join(", ")}`,
            matchPackageNames: packages,
            minimumReleaseAge: null,
          },
          {
            description: GITHUB_ACTIONS_PIN_POLICY,
            matchManagers: ["github-actions"],
            enabled: false,
          },
          {
            description: RUNNER_IMAGE_PIN_POLICY,
            matchDatasources: ["github-runners"],
            enabled: false,
          },
        ],
        vulnerabilityAlerts: { enabled: true },
      },
      null,
      2,
    ) + "\n";

  return json
    .replace(
      `{\n      "description": ${JSON.stringify(GITHUB_ACTIONS_PIN_POLICY)}`,
      `{\n${commentLines(GITHUB_ACTIONS_PIN_POLICY)}\n      "description": ${JSON.stringify(GITHUB_ACTIONS_PIN_POLICY)}`,
    )
    .replace(
      `{\n      "description": ${JSON.stringify(RUNNER_IMAGE_PIN_POLICY)}`,
      `{\n${commentLines(RUNNER_IMAGE_PIN_POLICY)}\n      "description": ${JSON.stringify(RUNNER_IMAGE_PIN_POLICY)}`,
    );
}

export const blockRenovate = base.createBlock({
  about: {
    name: "Renovate",
  },
  produce({ options }) {
    return {
      files: {
        "renovate.json": createRenovateJson(options.pluginPackages),
      },
    };
  },
});
