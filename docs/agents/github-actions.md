# GitHub Actions pins

`@jaykingson/vite-plus-base` pins CI runner images and third-party GitHub Actions. The Bingo Stratum block `blockGitHubActionsCI` is the source. `vp run bingo` writes `.github/workflows` and `.github/actions/prepare`. A second `vp run bingo` leaves those files unchanged.

## Current pins

| Use                             | Version        | Commit                                     | Released                     |
| ------------------------------- | -------------- | ------------------------------------------ | ---------------------------- |
| `actions/checkout`              | `v7.0.1`       | `3d3c42e5aac5ba805825da76410c181273ba90b1` | 2026-07-20                   |
| `voidzero-dev/setup-vp`         | `v1.22.0`      | `cab1ab9eaff52d4857875f4f2c016e36af8f2c76` | 2026-10-23                   |
| `changesets/action/select-mode` | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `changesets/action/version`     | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `changesets/action/pack`        | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `changesets/action/publish`     | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `runs-on`                       | `ubuntu-26.04` | image label                                | explicit GitHub-hosted image |

`runs-on` names that image. The floating `ubuntu-latest` label is not used. Local actions stay path references (`.github/actions/prepare`).

## Upgrades

vite-plus-base pins GitHub Actions and runner images deliberately. Renovate does not bump the github-actions manager or runner images. The base maintainer upgrades them in a deliberate PR after a release is at least 2 days old.

That exclusion is in the `renovate.json` this base ships: the `github-actions` manager is disabled, and `github-runners` updates are disabled. Change `PINNED_ACTIONS` or `DEFAULT_RUNNER` in the template, then run `vp run bingo`. Consumer repositories pick up a new pin by upgrading `@jaykingson/vite-plus-base` and running `vp run bingo`.
