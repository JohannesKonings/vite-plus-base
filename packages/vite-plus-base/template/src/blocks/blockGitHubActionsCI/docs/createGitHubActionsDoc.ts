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

## Entity-level diff

\`.github/workflows/sem.yaml\` runs on \`pull_request\` (\`opened\`, \`synchronize\`, \`reopened\`). It checks out the repository and runs \`.github/scripts/sem-comment.mjs\`. That script installs the pinned sem release and reads \`sem diff --format json\`. The comment keeps one always-visible summary line (\`1 added, 1 modified across 1 file\`) and a collapsed \`<details>\` block per file. Each block is a diff fence: \`+\` added, \`!\` modified, \`-\` deleted. Property value changes are nested \`-\` / \`+\` lines. Later pushes update that same comment. \`sem impact\` stays a local command.

Fork pull requests are skipped, because the default \`GITHUB_TOKEN\` cannot write comments there. The comment step sets \`continue-on-error\`, and the script reports sem failures as warnings.

\`vp run bingo\` writes this workflow. A consumer repository gets it by upgrading \`@jaykingson/vite-plus-base\` and running \`vp run bingo\`.

## Upgrades

${GITHUB_ACTIONS_PIN_POLICY}

That exclusion is in the \`renovate.json\` this base ships: the \`github-actions\` manager is disabled, and \`github-runners\` updates are disabled. Change \`PINNED_ACTIONS\` or \`DEFAULT_RUNNER\` in the template, then run \`vp run bingo\`. Consumer repositories pick up a new pin by upgrading \`@jaykingson/vite-plus-base\` and running \`vp run bingo\`.
`;
}
