# @jaykingson/vite-plus-base

## 0.0.23

### Patch Changes

- 7de5ef8: Format files after `changeset version` in the release workflow so Version Packages pull requests pass `vp fmt`.
- e1056ec: Post one sticky projections diff comment on same-repo pull requests. The workflow downloads the pinned projections binary and does not use the upstream action.
- 340a810: Run the Release version step as `vp run version-packages` so `changesets/action/version` gets one command, and keep `vp exec changeset version && vp fmt` in that root script.

## 0.0.22

### Patch Changes

- a3a8e24: Keep root check-all running every check when one fails, and version public packages with Changesets.

  Root `check-all` uses `vp check --continue-on-error` so format, lint, and types all report. A workspace registry declares `apps/<name>` and `packages/<name>`. `check-packages` fails when the workspace and that registry disagree. Public packages are released from the Version Packages pull request.
