# AGENTS.md

- Use `vp` for install, check, build, test, and lint. Do not run `pnpm`, `npm`, or `yarn` directly.
- Before completing substantial changes, run `vp check --fix --continue-on-error` to fix what it can and list every remaining error, then `vp run check-all`.

## Agent skills

### Issue tracker

Issues live in GitHub Issues. Use the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Canonical triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context: see `GLOSSARY-MAP.md` for per-context glossaries. See `docs/agents/domain.md`.

### Bingo plugins

Plugin blocks are listed in `bingo.plugins`. The design is `docs/design/bingo-blocks-plugin.md`. See `docs/agents/bingo-blocks.md`.

### TypeScript

Type-check with `vp check` (`tsrs`). `@jaykingson/vite-plus-base` owns the `tsrs` version. `vp run bingo` writes it into root devDependencies or the pnpm catalog. See `docs/agents/typescript.md`.

### Checks

Before finishing, run `vp check --fix --continue-on-error` to fix what it can and list every remaining error, then `vp run check-all`. `vp check` is format, lint, and types. `test` is Vitest. `check-<thing>` is one CLI check in the owning package. Root `check-all` runs everything. See `docs/agents/checks.md`.

### GitHub Actions

CI runner images and action versions are pinned by `@jaykingson/vite-plus-base`. Renovate does not bump them. Pull requests get one sem entity-diff comment and one projections diff comment. See `docs/agents/github-actions.md`.

### vp create

`vp create @jaykingson` scaffolds a repository (`vp create @jaykingson:monorepo` selects it directly). Pass plugin package names after `--` (`--plugins @example/example-plugin`). Option flags are `--<plugin-id>.<option>`. `vp run bingo` re-applies the template from `bingo.plugins` and does not ask again. See `docs/agents/create.md`.

### Vite DevTools

`vp run devtools` starts the workspace-root dev server and prints the `/__devtools/` URL. The task and plugin come from `defineWorkspaceConfig`. The Vite Task panel lists `vp run` tasks. See `docs/agents/devtools.md`.

### Changesets

Add a changeset in every pull request that changes a public package (`vp exec changeset`). See `docs/agents/changesets.md`.
