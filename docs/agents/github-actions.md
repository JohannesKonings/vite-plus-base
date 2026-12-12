# GitHub Actions pins

`@jaykingson/vite-plus-base` pins CI runner images and third-party GitHub Actions. The Bingo Stratum block `blockGitHubActionsCI` is the source. `vp run bingo` writes `.github/workflows`, `.github/scripts`, `.github/projections`, and `.github/actions/prepare`. A second `vp run bingo` leaves those files unchanged.

## Current pins

| Use                             | Version        | Commit                                     | Released                     |
| ------------------------------- | -------------- | ------------------------------------------ | ---------------------------- |
| `actions/checkout`              | `v7.0.1`       | `3d3c42e5aac5ba805825da76410c181273ba90b1` | 2026-07-20                   |
| `voidzero-dev/setup-vp`         | `v1.22.0`      | `cab1ab9eaff52d4857875f4f2c016e36af8f2c76` | 2026-10-23                   |
| `changesets/action/select-mode` | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `changesets/action/version`     | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `changesets/action/pack`        | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `changesets/action/publish`     | `v2.1.2`       | `ae32849d5ba541f9ae29e40e22a623bc13562f51` | 2026-09-07                   |
| `Ataraxy-Labs/sem/action`       | `v0.30.1`      | `036dde8e9cbeb2e9a835a87558f9ec306415a9bf` | 2026-11-10                   |
| `githubnext/projections`        | `v0.3.6`       | `34d3cdf0a6e87e8144574da4cce77b2736dc1a80` | 2026-12-08                   |
| `runs-on`                       | `ubuntu-26.04` | image label                                | explicit GitHub-hosted image |

`runs-on` names that image. The floating `ubuntu-latest` label is not used. Local actions stay path references (`.github/actions/prepare`).

## Entity-level diff

`.github/workflows/sem.yaml` runs on `pull_request` (`opened`, `synchronize`, `reopened`). Checkout uses `fetch-depth: 0`, then `.github/scripts/sem-comment.mjs` installs the pinned sem release and reads `sem diff --format json` between the pull request base and head. The comment is one `<details>` element. Its summary is `sem: 1 added, 1 modified across 1 file`. Inside, a diff fence lists each file and its entities (`+` added, `!` modified, `-` deleted), with property value changes on nested `-` / `+` lines. Later pushes update that same comment. `sem impact` stays a local command.

Fork pull requests are skipped, because the default `GITHUB_TOKEN` cannot write comments there. The comment step sets `continue-on-error`, and the script reports sem failures as warnings.

`vp run bingo` writes this workflow. A consumer repository gets it by upgrading `@jaykingson/vite-plus-base` and running `vp run bingo`.

## Projection diff

`.github/workflows/projections.yaml` runs on `pull_request` (`opened`, `synchronize`, `reopened`). The job runs only when the pull request head is in this repository. Checkout uses `fetch-depth: 0`, which is what `projections compare <base>...<head>` needs for the merge-base. The job then runs `.github/actions/prepare` and `vp install --frozen-lockfile` so `typescript-public-api` can load the repository's TypeScript compiler. `.github/scripts/projections-comment.mjs` downloads the pinned `gh-projections-linux-amd64` or `gh-projections-linux-arm64` release asset (a raw executable, with its `.sha256` file), requires that digest to match the sha256 pinned next to `PINNED_ACTIONS`, and runs `projections compare <base>...<head> -p <id> --definition head --json` for `typescript-public-api`, `workspace-dependencies`, and `github-actions-jobs`.

`--definition head` applies the pull request's `.github/projections/*.json` definitions to both revisions, including a pull request that introduces those files. `github-actions-jobs` reads `.github/workflows/ci.yaml` only. A projection that is not defined, whose subject is absent on both revisions, or whose TypeScript compiler is not installed is not applicable. Any other failure is unavailable. The script warns and continues with the other projections. `workspace-dependencies` and `github-actions-jobs` read git objects, so they still run when install fails.

The comment is one `<details>` element behind `<!-- projections-diff -->`. Its summary lists each projection's counts (`projections: typescript-public-api 1 added, 2 modified; workspace-dependencies no changes; github-actions-jobs not applicable`). Inside, a diff fence lists each projection's added, removed, and modified items. Later pushes update that same comment.

When nothing was added, removed, or modified, the script does not create a comment. If that sticky comment already exists, the script updates it to the no-changes summary so the previous diff does not stay. It does not delete the comment.

Fork pull requests are skipped, because the default `GITHUB_TOKEN` cannot write comments there. Prepare, install, and the comment step set `continue-on-error`. The workflow does not use the `githubnext/projections` action. `gh attestation verify` runs when `gh` is on the runner. If attestation fails, the script warns and still runs the binary whose digest matched the pin. The `.sha256` file published beside the asset has to carry that same pin. `v0.4.0` was published inside the 2-day minimum, so the pin stays on the release in the table above.

`vp run bingo` rewrites the workflow, the script, and the three definition files. A consumer repository gets them by upgrading `@jaykingson/vite-plus-base` and running `vp run bingo`.

## Upgrades

vite-plus-base pins GitHub Actions and runner images deliberately. Renovate does not bump the github-actions manager or runner images. The base maintainer upgrades them in a deliberate PR after a release is at least 2 days old.

That exclusion is in the `renovate.json` this base ships: the `github-actions` manager is disabled, and `github-runners` updates are disabled. Change `PINNED_ACTIONS` or `DEFAULT_RUNNER` in the template, then run `vp run bingo`. Consumer repositories pick up a new pin by upgrading `@jaykingson/vite-plus-base` and running `vp run bingo`.
