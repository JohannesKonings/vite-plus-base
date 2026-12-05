import { DEFAULT_RUNNER } from "../constants.ts";
import { GITHUB_ACTIONS_PIN_POLICY, PINNED_ACTIONS } from "../actions/pinnedActions.ts";

function pinRows() {
  return Object.entries(PINNED_ACTIONS)
    .map(
      ([action, pin]) =>
        `| \`${action}\` | \`${pin.version}\` | \`${pin.sha}\` | ${pin.released} |`,
    )
    .join("\n");
}

export function createGitHubActionsDoc() {
  return `# GitHub Actions pins

\`@jaykingson/vite-plus-base\` pins CI runner images and third-party GitHub Actions. The Bingo Stratum block \`blockGitHubActionsCI\` is the source. \`vp run bingo\` writes \`.github/workflows\` and \`.github/actions/prepare\`. A second \`vp run bingo\` leaves those files unchanged.

## Current pins

| Use | Version | Commit | Released |
| --- | --- | --- | --- |
${pinRows()}
| \`runs-on\` | \`${DEFAULT_RUNNER}\` | image label | explicit GitHub-hosted image |

\`runs-on\` names that image. The floating \`ubuntu-latest\` label is not used. Local actions stay path references (\`.github/actions/prepare\`).

## Upgrades

${GITHUB_ACTIONS_PIN_POLICY}

That exclusion is in the \`renovate.json\` this base ships: the \`github-actions\` manager is disabled, and \`github-runners\` updates are disabled. Change \`PINNED_ACTIONS\` or \`DEFAULT_RUNNER\` in the template, then run \`vp run bingo\`. Consumer repositories pick up a new pin by upgrading \`@jaykingson/vite-plus-base\` and running \`vp run bingo\`.
`;
}
