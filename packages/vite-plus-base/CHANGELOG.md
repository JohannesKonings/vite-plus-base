# @jaykingson/vite-plus-base

## 0.0.22

### Patch Changes

- a3a8e24: Keep root check-all running every check when one fails, and version public packages with Changesets.
  
  Root `check-all` uses `vp check --continue-on-error` so format, lint, and types all report. A workspace registry declares `apps/<name>` and `packages/<name>`. `check-packages` fails when the workspace and that registry disagree. Public packages are released from the Version Packages pull request.
