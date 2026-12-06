# Create end to end

`.github/workflows/create-e2e.yaml` is part of this repository. It is not produced by `blockGitHubActionsCI`, and `vp run bingo` leaves the file in place. Shipping that job in the template would make every consumer pack `@jaykingson/vite-plus-base` and run Verdaccio.

The job publishes the packed `@jaykingson/create` and `@jaykingson/vite-plus-base` to a local Verdaccio (`verdaccio@6.11.4`, started with `vp dlx`). Those two names are not proxied to npm, so `vp create` cannot install an older release. Everything else, including `@jaykingson/cdk-toolbox`, is proxied.

pnpm's built-in `minimumReleaseAge` is 1440 minutes. A package published during the job is younger than that, and the scaffold writes `minimumReleaseAge: 2880` with `minimumReleaseAgeStrict: true`. The job exports `PNPM_CONFIG_MINIMUM_RELEASE_AGE=0` before `vp create`, `vp install`, `vp check`, and `vp test`. That variable overrides the built-in cutoff and the generated `pnpm-workspace.yaml`. It also sets `PNPM_CONFIG_STORE_DIR` and `PNPM_CONFIG_CACHE_DIR` under a temporary directory, so a republished version is not reused from an older dlx unpack of that same version. The create directory's `.npmrc` sets `registry` to Verdaccio, which is the registry `vp create` uses to read `@jaykingson/create`.

The job runs:

```bash
vp create @jaykingson:monorepo --package-manager pnpm --no-interactive -- --directory e2e-app
vp create @jaykingson:monorepo --package-manager pnpm --no-interactive -- --directory e2e-app --plugins cdk-toolbox
```

Each generated repository must pass `vp install`, `vp check`, and `vp test`. The installed package must be the version this repository just published, its `vite-plus-base` bin must point at `./dist/template/bin/index.mjs`, and the workspace preset must still register `vp exec vite-plus-base-bingo`.
