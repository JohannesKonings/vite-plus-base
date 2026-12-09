# CI release: Changesets and npm trusted publishing

The generated `release.yaml` workflow uses Changesets. A push to `main` opens or updates a pull request titled Version Packages. Merging that pull request publishes with **npm trusted publishing (OIDC)** and creates GitHub releases. The publish job sets `id-token: write` and does not set `NPM_TOKEN`.

See `docs/agents/changesets.md` for the pull request check and the root commands.

## One-time setup per public package

1. Publish the first version manually from your machine (`npm publish`).
2. On [npmjs.com](https://www.npmjs.com), open the package → **Settings** → **Trusted publishing** → **GitHub Actions**.
3. Configure:
   - **Organization or user** — your GitHub owner
   - **Repository** — this repository
   - **Workflow filename** — `release.yaml`
   - **Allowed actions** — `npm publish`
4. Ensure the package `package.json` has a `repository` field pointing at this GitHub repo.
5. After verifying CI publish works, enable **Require two-factor authentication and disallow tokens** under **Publishing access**.
6. Under the repository's Actions → General, enable **Allow GitHub Actions to create and approve pull requests**.

Optional CLI (npm ≥11.15):

```bash
npm trust github --file release.yaml --allow-publish
```

## Optional GitHub environment gate

Set `bingo.blockGitHubActionsCI.npmEnvironment` in `vite.config.ts` to add an approval gate on the publish job (for example `npm`). The environment name must match the trusted publisher configuration on npmjs.com.

## Token fallback

If trusted publishing is not available yet, set `bingo.blockGitHubActionsCI.auth: 'token'` and add an `NPM_TOKEN` repository secret with a granular **read and write (publish and stage)** token. Prefer migrating to OIDC when possible.
