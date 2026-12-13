# Changesets

Public packages are versioned with Changesets. `blockChangesets` writes this setup when the merged workspace registry has at least one `packages.<name>.public: true` entry. Apps and packages with `public: false` are ignored.

## Pull requests

Add a changeset in every pull request that changes a public package:

```bash
vp exec changeset
```

The pull request workflow `.github/workflows/changeset.yaml` runs `vp exec changeset status --since=origin/main`. It fails when a public package changed and the branch has no changeset. One changeset satisfies that command, so name the public package that changed. `changeset-release/*` is the Version Packages branch, and that check skips it.

An empty changeset records a change that should not publish:

```bash
vp exec changeset add --empty
```

## Release

`.github/workflows/release.yaml` runs on push to `main`:

1. `changesets/action/select-mode` chooses version, publish, or none.
2. Version opens or updates a pull request titled Version Packages. The version step runs `script: vp run version-packages`. `changesets/action/version` executes `script` as one command. The root `version-packages` script is `vp exec changeset version && vp fmt`.
3. After that pull request merges, pack runs `vp run check-all` and the workspace build, then `changesets/action/pack`.
4. Publish uses npm trusted publishing. The publish job sets `id-token: write` and does not set `NPM_TOKEN`. It creates GitHub releases.

In the repository settings, under Actions → General, enable **Allow GitHub Actions to create and approve pull requests**.

## Trusted publishing

For each public package, configure npm trusted publishing for the workflow file `release.yaml`, the same way as a direct `npm publish` from GitHub Actions. The package `package.json` needs a `repository` field for this GitHub repo. Publish the first version once from a machine before trusted publishing can be required.

Optional CLI (npm ≥11.15):

```bash
npm trust github --file release.yaml --allow-publish
```

Set `bingo.blockGitHubActionsCI.npmEnvironment` to require approval on the publish job. The environment name must match the trusted publisher on npmjs.com.

## Token fallback

Set `bingo.blockGitHubActionsCI.auth` to `token` and add an `NPM_TOKEN` repository secret with a granular publish token. Prefer OIDC.

## Root commands

| Script             | Command                               |
| ------------------ | ------------------------------------- |
| `changeset`        | `vp exec changeset`                   |
| `version-packages` | `vp exec changeset version && vp fmt` |
| `release`          | `vp exec changeset publish`           |
