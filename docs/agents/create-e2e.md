# Create end to end

`.github/workflows/create-e2e.yaml` is part of this repository. It is not produced by `blockGitHubActionsCI`, and `vp run bingo` leaves the file in place. Shipping that job in the template would make every consumer pack `@jaykingson/vite-plus-base` and run Verdaccio.

The job publishes the packed `@jaykingson/create` and `@jaykingson/vite-plus-base` to a local Verdaccio (`verdaccio@6.11.4`, started with `vp dlx`). It also publishes the in-repo `@example/example-plugin` fixture there, after rewriting its source import to `@jaykingson/vite-plus-base` and stripping types. That package stays `private` in the repository and is not published to npm. Those three names are not proxied to npm, so `vp create` cannot install an older release of the base, and the example plugin cannot be fetched from npm. Other packages are proxied.

pnpm's built-in `minimumReleaseAge` is 1440 minutes. A package published during the job is younger than that, and the scaffold writes `minimumReleaseAge: 2880` with `minimumReleaseAgeStrict: true`. The job exports `PNPM_CONFIG_MINIMUM_RELEASE_AGE=0` before `vp create`, `vp install`, `vp check`, `vp test`, and `vp run check-all`. That variable overrides the built-in cutoff and the generated `pnpm-workspace.yaml`. It also sets `PNPM_CONFIG_STORE_DIR` and `PNPM_CONFIG_CACHE_DIR` under a temporary directory, so a republished version is not reused from an older dlx unpack of that same version. The create directory's `.npmrc` sets `registry` to Verdaccio, which is the registry `vp create` uses to read `@jaykingson/create`.

The job runs:

```bash
vp create @jaykingson:monorepo --package-manager pnpm --no-interactive -- --directory e2e-app
```

The generated repository must pass `vp install`, `vp check`, `vp test`, and `vp run check-all`, and it must contain the template's `.github/workflows/ci.yaml`. The no-plugin scaffold's root `check-all` is `vp check --continue-on-error && vp run check-packages && vp test`, with no `vp run -r check-all` step. No `package.json` script name may match a Vite+ task in that scaffold (`bingo`, `check-packages`, and `devtools` on a `defineWorkspaceConfig` root). The packed tarball's `vite-plus-base` bin is checked by `packages/vite-plus-base/tests/dlx-bin.test.ts`.

The same job then scaffolds a second repository:

```bash
vp create @jaykingson:monorepo --package-manager pnpm --no-interactive -- --directory e2e-plugin-app --plugins @example/example-plugin --example-plugin.owner e2e-owner
```

`apps/example-app` (the directory the fixture declares) must exist. Its `EXAMPLE.md` must contain `Owner: e2e-owner`, and its `vite.config.ts` must pass that value into `preset`. `pnpm-workspace.yaml` `minimumReleaseAgeExclude` and the Renovate `matchPackageNames` rule must list `@jaykingson/vite-plus-base` and `@example/example-plugin`. After `vp install`, the job records `minimumReleaseAgeExclude`, writes `scripts["check-all"]` on `apps/example-app`, runs `vp run bingo`, and checks that `.dependency-cruiser.cjs` is still there, that every recorded exclude entry is still there, and that the root `check-all` now includes `vp run -r check-all`. That repository must also pass `vp install`, `vp check`, `vp test`, and `vp run check-all`.
