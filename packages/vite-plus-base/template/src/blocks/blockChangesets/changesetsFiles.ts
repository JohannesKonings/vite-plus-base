import { resolveUses } from "../blockGitHubActionsCI/actions/resolveUses.ts";
import { DEFAULT_RUNNER } from "../blockGitHubActionsCI/constants.ts";
import { formatWorkflowYaml } from "../files/formatWorkflowYaml.ts";
import type { WorkspaceShape } from "../intake/detectWorkspaceShape.ts";

export const CHANGESETS_CLI_PACKAGE = "@changesets/cli";
export const CHANGESETS_CLI_RANGE = "^3.1.0";
export const CHANGESETS_CONFIG_SCHEMA = "https://unpkg.com/@changesets/config@4.1.0/schema.json";

export const CHANGESET_SCRIPTS = {
  changeset: "vp exec changeset",
  "version-packages": "vp exec changeset version && vp fmt",
  release: "vp exec changeset publish",
} as const;

const VERSION_SCRIPT = "vp run version-packages";

export function createChangesetsConfig(ignore: readonly string[]): string {
  return `${JSON.stringify(
    {
      $schema: CHANGESETS_CONFIG_SCHEMA,
      changelog: "@changesets/cli/changelog",
      commit: false,
      fixed: [],
      linked: [],
      access: "public",
      baseBranch: "main",
      updateInternalDependencies: "patch",
      ignore: [...ignore].sort(),
      privatePackages: { version: false, tag: false },
      prettier: false,
    },
    null,
    2,
  )}\n`;
}

export function createChangesetsReadme(): string {
  return `# Changesets

Public packages in this repository are versioned with [Changesets](https://github.com/changesets/changesets).

Add a changeset in every pull request that changes a public package:

\`\`\`bash
vp exec changeset
\`\`\`

A change that should not publish a package still needs an empty changeset when that package's files changed:

\`\`\`bash
vp exec changeset add --empty
\`\`\`

\`vp run bingo\` writes this config when the workspace registry has a public package. Apps and packages with \`public: false\` are listed in \`ignore\`. Pushing to \`main\` opens or updates a pull request titled Version Packages. Merging that pull request publishes with npm trusted publishing and creates GitHub releases.

See \`docs/agents/changesets.md\`.
`;
}

export function createChangesetsCiReleaseDoc(): string {
  return `# CI release: Changesets and npm trusted publishing

The generated \`release.yaml\` workflow uses Changesets. A push to \`main\` opens or updates a pull request titled Version Packages. Merging that pull request publishes with **npm trusted publishing (OIDC)** and creates GitHub releases. The publish job sets \`id-token: write\` and does not set \`NPM_TOKEN\`.

See \`docs/agents/changesets.md\` for the pull request check and the root commands.

## One-time setup per public package

1. Publish the first version manually from your machine (\`npm publish\`).
2. On [npmjs.com](https://www.npmjs.com), open the package → **Settings** → **Trusted publishing** → **GitHub Actions**.
3. Configure:
   - **Organization or user** — your GitHub owner
   - **Repository** — this repository
   - **Workflow filename** — \`release.yaml\`
   - **Allowed actions** — \`npm publish\`
4. Ensure the package \`package.json\` has a \`repository\` field pointing at this GitHub repo.
5. After verifying CI publish works, enable **Require two-factor authentication and disallow tokens** under **Publishing access**.
6. Under the repository's Actions → General, enable **Allow GitHub Actions to create and approve pull requests**.

Optional CLI (npm ≥11.15):

\`\`\`bash
npm trust github --file release.yaml --allow-publish
\`\`\`

## Optional GitHub environment gate

Set \`bingo.blockGitHubActionsCI.npmEnvironment\` in \`vite.config.ts\` to add an approval gate on the publish job (for example \`npm\`). The environment name must match the trusted publisher configuration on npmjs.com.

## Token fallback

If trusted publishing is not available yet, set \`bingo.blockGitHubActionsCI.auth: 'token'\` and add an \`NPM_TOKEN\` repository secret with a granular **read and write (publish and stage)** token. Prefer migrating to OIDC when possible.
`;
}

export function createChangesetsDoc(): string {
  return `# Changesets

Public packages are versioned with Changesets. \`blockChangesets\` writes this setup when the merged workspace registry has at least one \`packages.<name>.public: true\` entry. Apps and packages with \`public: false\` are ignored.

## Pull requests

Add a changeset in every pull request that changes a public package:

\`\`\`bash
vp exec changeset
\`\`\`

The pull request workflow \`.github/workflows/changeset.yaml\` runs \`vp exec changeset status --since=origin/main\`. It fails when a public package changed and the branch has no changeset. One changeset satisfies that command, so name the public package that changed. \`changeset-release/*\` is the Version Packages branch, and that check skips it.

An empty changeset records a change that should not publish:

\`\`\`bash
vp exec changeset add --empty
\`\`\`

## Release

\`.github/workflows/release.yaml\` runs on push to \`main\`:

1. \`changesets/action/select-mode\` chooses version, publish, or none.
2. Version opens or updates a pull request titled Version Packages. The version step runs \`script: vp run version-packages\`. \`changesets/action/version\` executes \`script\` as one command. The root \`version-packages\` script is \`vp exec changeset version && vp fmt\`.
3. After that pull request merges, pack runs \`vp run check-all\` and the workspace build, then \`changesets/action/pack\`.
4. Publish uses npm trusted publishing. The publish job sets \`id-token: write\` and does not set \`NPM_TOKEN\`. It creates GitHub releases.

In the repository settings, under Actions → General, enable **Allow GitHub Actions to create and approve pull requests**.

## Trusted publishing

For each public package, configure npm trusted publishing for the workflow file \`release.yaml\`, the same way as a direct \`npm publish\` from GitHub Actions. The package \`package.json\` needs a \`repository\` field for this GitHub repo. Publish the first version once from a machine before trusted publishing can be required.

Optional CLI (npm ≥11.15):

\`\`\`bash
npm trust github --file release.yaml --allow-publish
\`\`\`

Set \`bingo.blockGitHubActionsCI.npmEnvironment\` to require approval on the publish job. The environment name must match the trusted publisher on npmjs.com.

## Token fallback

Set \`bingo.blockGitHubActionsCI.auth\` to \`token\` and add an \`NPM_TOKEN\` repository secret with a granular publish token. Prefer OIDC.

## Root commands

| Script | Command |
| --- | --- |
| \`changeset\` | \`vp exec changeset\` |
| \`version-packages\` | \`vp exec changeset version && vp fmt\` |
| \`release\` | \`vp exec changeset publish\` |
`;
}

function installSteps() {
  return [
    {
      name: "Check out repo",
      uses: resolveUses("actions/checkout"),
      with: { "persist-credentials": false },
    },
    { name: "Prepare", uses: "./.github/actions/prepare" },
    { name: "Install", run: "vp install --frozen-lockfile" },
  ];
}

export function createChangesetsReleaseWorkflow({
  workspaceShape,
  auth = "oidc",
  npmEnvironment,
}: {
  workspaceShape: WorkspaceShape;
  auth?: "oidc" | "token";
  npmEnvironment?: string;
}): string {
  const buildCommand = workspaceShape === "package-workspace" ? "vp run -r build" : "vp build";
  const publishPermissions: Record<string, string> = {
    contents: "write",
    ...(auth === "token" ? {} : { "id-token": "write" }),
  };
  const publishSteps: Array<Record<string, unknown>> = [...installSteps()];

  if (auth === "token") {
    publishSteps.push({
      name: "Configure npm token",
      run: 'npm config set //registry.npmjs.org/:_authToken "$NPM_TOKEN" --location user',
      env: { NPM_TOKEN: "${{ secrets.NPM_TOKEN }}" },
    });
  }

  publishSteps.push({
    name: "Publish packages",
    uses: resolveUses("changesets/action/publish"),
    with: {
      "pack-dir-artifact-id": "${{ needs.pack.outputs.pack-dir-artifact-id }}",
      "create-github-releases": true,
    },
  });

  return formatWorkflowYaml({
    name: "Release",
    on: { push: { branches: ["main"] } },
    permissions: { contents: "read" },
    concurrency: { group: "${{ github.workflow }}-${{ github.ref }}" },
    jobs: {
      "select-mode": {
        name: "Select mode",
        "runs-on": DEFAULT_RUNNER,
        outputs: {
          mode: "${{ steps.select-mode.outputs.mode }}",
          "publish-plan-artifact-id": "${{ steps.select-mode.outputs.publish-plan-artifact-id }}",
        },
        permissions: { contents: "read" },
        steps: [
          ...installSteps(),
          {
            name: "Select Changesets mode",
            id: "select-mode",
            uses: resolveUses("changesets/action/select-mode"),
          },
        ],
      },
      version: {
        name: "Version Packages",
        if: "needs.select-mode.outputs.mode == 'version'",
        needs: "select-mode",
        "runs-on": DEFAULT_RUNNER,
        permissions: { contents: "write", "pull-requests": "write" },
        steps: [
          ...installSteps(),
          {
            name: "Open or update the Version Packages pull request",
            uses: resolveUses("changesets/action/version"),
            with: {
              script: VERSION_SCRIPT,
              "pr-title": "Version Packages",
              "commit-message": "Version Packages",
            },
          },
        ],
      },
      pack: {
        name: "Pack",
        if: "needs.select-mode.outputs.mode == 'publish'",
        needs: "select-mode",
        "runs-on": DEFAULT_RUNNER,
        outputs: {
          "pack-dir-artifact-id": "${{ steps.pack.outputs.pack-dir-artifact-id }}",
        },
        permissions: { contents: "read" },
        steps: [
          ...installSteps(),
          { name: "Check", run: "vp run check-all" },
          { name: "Build", run: buildCommand },
          {
            name: "Pack packages",
            id: "pack",
            uses: resolveUses("changesets/action/pack"),
            with: {
              "publish-plan-artifact-id":
                "${{ needs.select-mode.outputs.publish-plan-artifact-id }}",
            },
          },
        ],
      },
      publish: {
        name: "Publish",
        needs: "pack",
        "runs-on": DEFAULT_RUNNER,
        ...(npmEnvironment ? { environment: npmEnvironment } : {}),
        permissions: publishPermissions,
        steps: publishSteps,
      },
    },
  });
}

export function createChangesetCheckWorkflow(): string {
  return formatWorkflowYaml({
    name: "Changeset",
    on: { pull_request: {} },
    permissions: { contents: "read" },
    jobs: {
      changeset: {
        name: "Changeset",
        if: "!startsWith(github.head_ref, 'changeset-release/')",
        "runs-on": DEFAULT_RUNNER,
        steps: [
          {
            name: "Check out repo",
            uses: resolveUses("actions/checkout"),
            with: { "fetch-depth": 0 },
          },
          { name: "Prepare", uses: "./.github/actions/prepare" },
          { name: "Install", run: "vp install --frozen-lockfile" },
          { name: "Fetch main", run: "git fetch origin main" },
          {
            name: "Require a changeset for public package changes",
            run: "vp exec changeset status --since=origin/main",
          },
        ],
      },
    },
  });
}
