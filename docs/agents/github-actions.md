# GitHub Actions pins

`@jaykingson/vite-plus-base` pins CI runner images and third-party GitHub Actions. The Bingo Stratum block `blockGitHubActionsCI` is the source. `vp run bingo` writes `.github/workflows` and `.github/actions/prepare`. A second `vp run bingo` leaves those files unchanged.

## Current pins

| Use                       | Version        | Commit                                     | Released                     |
| ------------------------- | -------------- | ------------------------------------------ | ---------------------------- |
| `actions/checkout`        | `v7.0.1`       | `3d3c42e5aac5ba805825da76410c181273ba90b1` | 2026-07-20                   |
| `voidzero-dev/setup-vp`   | `v1.22.0`      | `cab1ab9eaff52d4857875f4f2c016e36af8f2c76` | 2026-10-23                   |
| `Ataraxy-Labs/sem/action` | `v0.30.1`      | `036dde8e9cbeb2e9a835a87558f9ec306415a9bf` | 2026-11-10                   |
| `runs-on`                 | `ubuntu-26.04` | image label                                | explicit GitHub-hosted image |

`runs-on` names that image. The floating `ubuntu-latest` label is not used. Local actions stay path references (`.github/actions/prepare`).

## Entity-level diff

`.github/workflows/sem.yaml` runs on `pull_request` (`opened`, `synchronize`, `reopened`). It checks out the repository and runs the pinned `Ataraxy-Labs/sem/action`. The action posts one comment listing added, modified, and deleted functions, classes, and methods, then updates that same comment on later pushes. `sem-version` is that same release. The workflow posts that entity diff; `sem impact` stays a local command.

Fork pull requests are skipped, because the default `GITHUB_TOKEN` cannot write comments there. The sem step sets `continue-on-error`, and the action reports its own failures as warnings.

`vp run bingo` writes this workflow. A consumer repository gets it by upgrading `@jaykingson/vite-plus-base` and running `vp run bingo`.

## Upgrades

vite-plus-base pins GitHub Actions and runner images deliberately. Renovate does not bump the github-actions manager or runner images. The base maintainer upgrades them in a deliberate PR after a release is at least 2 days old.

That exclusion is in the `renovate.json` this base ships: the `github-actions` manager is disabled, and `github-runners` updates are disabled. Change `PINNED_ACTIONS` or `DEFAULT_RUNNER` in the template, then run `vp run bingo`. Consumer repositories pick up a new pin by upgrading `@jaykingson/vite-plus-base` and running `vp run bingo`.
