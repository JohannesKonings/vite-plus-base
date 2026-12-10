# @jaykingson/vite-plus-base

Opinionated [vite-plus](https://viteplus.dev) defaults for monorepo roots, apps, and libraries.

## Install

```bash
pnpm add -D @jaykingson/vite-plus-base vite-plus
```

## Template (Bingo Stratum)

This package ships a [Bingo Stratum](https://www.create.bingo/engines/stratum/concepts/blocks) template that adds `dependency-cruiser` to `devDependencies`, installs [Matt Pocock's agent skills](https://github.com/mattpocock/skills) under `.agents/skills/`, applies GitHub engineering setup docs in `docs/agents/`, and writes a Vite DevTools agent doc. DevTools itself is a default of `defineWorkspaceConfig`. Scaffold a new repository with `vp create @jaykingson` or `vp create @jaykingson:monorepo`. That runs this package's `vite-plus-base` bin. A repository that does not already have `vite.config.ts` receives a starter `defineWorkspaceConfig` with `create.defaultTemplate` set to `@jaykingson` and `test.passWithNoTests` so `vp test` succeeds before any tests exist. That starter depends on this package, which registers the `bingo`, `check-packages`, and `devtools` tasks. An existing `vite.config.ts` is left unchanged.

### Blocks

The default preset runs these blocks: Package JSON, Git Hooks, Renovate, Agent Skills, GitHub Actions CI, TypeScript, Vite DevTools, VS Code, and Remove Files.

**GitHub Actions CI** writes `.github/workflows/ci.yaml`, `.github/workflows/sem.yaml`, `.github/workflows/projections.yaml`, `.github/scripts/sem-comment.mjs`, `.github/scripts/projections-comment.mjs`, `.github/projections/`, `.github/actions/prepare`, and `docs/agents/github-actions.md`. `sem.yaml` posts one sticky entity-diff comment on each same-repo pull request. The visible summary is the counts (`sem: 1 added, 1 modified across 1 file`); the entity layout is inside that single collapsed block and is updated on later pushes. `projections.yaml` posts one sticky projection diff on each same-repo pull request for `typescript-public-api`, `workspace-dependencies`, and `github-actions-jobs`. The visible summary is the counts per projection (`projections: typescript-public-api 1 added, 2 modified; workspace-dependencies no changes; github-actions-jobs not applicable`); the item list is inside that single collapsed block. When nothing changed, it creates no comment, and it updates an existing sticky comment to that no-changes summary so the previous diff does not stay. Upgrade this package and run `vp run bingo` to add them. Fork pull requests are skipped. The sem step and the projections prepare, install, and comment steps set `continue-on-error`.

**TypeScript** peers `tsrs` at the exact build this package tests with (the workspace catalog entry) and keeps that build in devDependencies. It is a peer, resolved at the consumer root: `vp check` and VS Code `js/ts.tsdk.path` (`./node_modules/tsrs/tsdk`) both load `./node_modules/tsrs`. `vp run bingo` writes the pin into root `devDependencies`, or into the pnpm catalog when the root already uses `catalog:`. It removes a direct `typescript` dependency. The block also writes `docs/agents/typescript.md`. The VS Code block sets `js/ts.tsdk.path`.

**Vite DevTools** is on by default for every `defineWorkspaceConfig` workspace. `@vitejs/devtools`, `@vitejs/devtools-rolldown`, `@vitejs/devtools-vite`, `@vitejs/devtools-vitest`, `@vitejs/devtools-vite-task`, and `@vitejs/devtools-oxc` are dependencies of this package, resolved from the preset rather than the consumer root. The plugin applies to the dev server (`embeddedVisibility: "passive"`). Rolldown may also run during build, and only when `VITE_DEVTOOLS_ROLLDOWN=true`, so a normal `vp build` is unchanged. The block writes `docs/agents/devtools.md` and does not edit `package.json` or `vite.config.ts`. Open the panels with:

```bash
vp run devtools
```

That runs `vp dev .` and prints the full `/__devtools/` URL. It does not pass `--open`, so a missing `wslview` or `xdg-open` does not log a spawn error. In a package workspace, plain `vp dev` still targets an app package. The task passes `.` so the server is the workspace root, which does not need an `index.html`. Details are written to `docs/agents/devtools.md`.

The DevTools packages are `^0.9.1`, the newest release older than the 2-day minimum release age. vite-plus 1.7 peers `@vitejs/devtools` at `^0.7.1 || ^0.8.0`. This repo allows `^0.9.1` under `peerDependencyRules`. A consumer install can warn about that peer until vite-plus widens it. `@vitejs/devtools-vitest` peers `vitest`, which stays a dependency of the workspace that runs tests, not of this package.

**First-time setup**:

```bash
vp create @jaykingson:monorepo -- --directory my-repo
vp create @jaykingson:monorepo -- --plugins @example/example-plugin --example-plugin.owner ada --directory ops
```

`--plugins` takes npm package names. The package must default-export `definePlugin(...)` from `<package>/vite-plus-base` and peer this package. A terminal with no flag shows a multiselect of `@jaykingson/create` `createConfig.plugins`, or a free-text prompt when that list is empty. `--no-plugins` selects none. Vite+ 1.7 only forwards template arguments that come after `--`, and it inherits the terminal, so the prompt works there.

Option flags are `--<plugin-id>.<option> <value>` (or `--<plugin-id>.<option>=<value>`). `id` is the plugin slug, not the package name.

Setup creates each path in the plugin's `directories` (default `[id]`). `.` is listed on the root `defineWorkspaceConfig`. `packages/...` uses `defineLibraryConfig`. Any other directory uses `defineApplicationConfig`. A plugin also contributes registry entries: `directories` of `apps/<name>` and `packages/<name>`, plus optional `apps` and `packages` fields. The root `defineWorkspaceConfig` registry wins on the same name. Declare every workspace package there. `vp run check-packages` checks the registry, and `vp run bingo` syncs `private`. A public package turns on Changesets. Add a changeset in every pull request that changes a public package. The new dependency uses `catalog:` when the repository already uses the pnpm catalog, and the installed version otherwise. Setup runs `vp install`, then `runBingo`, so the plugin blocks run. `vp run bingo` and `--mode transition` read `bingo.plugins` from the config and do not ask again. The pnpm `minimumReleaseAgeExclude` list keeps entries already in `pnpm-workspace.yaml` and adds this package plus every package imported as `<package>/vite-plus-base`. Renovate's exclude list is this package plus those plugin packages. Root `check-all` is `vp check --continue-on-error && vp run check-packages && vp test`, plus `vp run -r check-all` when a package defines `check-all`. See `docs/agents/checks.md`.

### Authoring a plugin

```ts
import { definePlugin } from "@jaykingson/vite-plus-base";
import { base } from "@jaykingson/vite-plus-base/bingo";

const notes = base.createBlock({
  about: { name: "Example notes" },
  produce() {
    return { files: { "EXAMPLE.md": "# Example\n" } };
  },
});

export default definePlugin({
  apiVersion: 1,
  id: "example-plugin",
  description: "Example plugin blocks for one application package.",
  directories: ["apps/example-app"],
  options: {
    owner: { type: "string", message: "Package owner", default: "ada" },
  },
  blocks: [notes],
  preset(options) {
    return base.createPreset({
      about: { name: "@example/example-plugin" },
      blocks: [notes],
    });
  },
});
```

```json
{
  "name": "@example/example-plugin",
  "type": "module",
  "exports": { "./vite-plus-base": "./dist/index.js" },
  "peerDependencies": { "@jaykingson/vite-plus-base": ">=0.0.19" }
}
```

`blocks` and `preset` use the same Stratum block and preset shape this runner already merges. `apiVersion` other than `1` fails at load, and the error names the supported version. File paths are package-relative (`EXAMPLE.md`). A repo-relative path must sit inside `directories`.

Plugin tests import `@jaykingson/vite-plus-base/testing` so the checker stays off the config entry:

```ts
import { assertPluginContract } from "@jaykingson/vite-plus-base/testing";
import { fileURLToPath } from "node:url";
import plugin from "./src/plugin.ts";

await assertPluginContract(plugin, {
  packageRoot: fileURLToPath(new URL("..", import.meta.url)),
});
```

The full contract is [docs/design/bingo-blocks-plugin.md](../../docs/design/bingo-blocks-plugin.md).

**Update after upgrading** `@jaykingson/vite-plus-base`:

```bash
vp run bingo
```

`vp run bingo` runs `vite-plus-base-bingo` in transition mode. The `vite-plus-base` bin calls that same `runBingo` runner. `--mode setup` is the default for a new repository, and `--mode transition` matches `vp run bingo`, including `bingo.plugins` and `.vite-plus-base/manifest.json`. When Vite+ passes `--mode transition` to an npm template, `vp create @jaykingson:monorepo --transition` can replace `vp run bingo`.

`defineWorkspaceConfig` registers a `bingo` task that runs `vite-plus-base-bingo` (transition mode) and then `vp check --fix`. Transition refreshes the `tsrs` pin and `docs/agents/typescript.md`. An existing `AGENTS.md` is left in place; new setups include a TypeScript subsection that points at that doc.

Without a local install, `vp create @jaykingson:monorepo` is the setup command. To re-apply the template from a checkout that already depends on this package, run `vp run bingo`, then `vp check --fix`.

The template merges `dependency-cruiser` into `package.json`, installs Matt Pocock skills under `.agents/skills/`, writes GitHub issue-tracker setup and `docs/agents/devtools.md` to `docs/agents/`, patches `AGENTS.md`, and runs `vp install`. DevTools and the `devtools` task arrive with the package version, through `defineWorkspaceConfig`. Re-run transition after upgrading to refresh the agent doc and the vendored skills snapshot.

### Agent skills

Skills from [mattpocock/skills](https://github.com/mattpocock/skills) are vendored into the template and emitted under `.agents/skills/<skill-name>/`. Transition mode also removes the legacy `.cursor/skills/` directory.

GitHub engineering setup is applied automatically (no interactive prompts):

- `docs/agents/issue-tracker.md` — GitHub Issues via `gh`
- `docs/agents/triage-labels.md` — canonical triage labels
- `docs/agents/domain.md` — domain doc consumer rules

### Glossary map

For monorepos, add a `glossaryMap` under `bingo.blockAgentSkills` in the root `vite.config.ts`. The template generates `GLOSSARY-MAP.md` from it on first setup; transition mode preserves an existing `GLOSSARY-MAP.md`, `docs/agents/*`, and custom `AGENTS.md` subsections.

```ts
export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "my-monorepo" },
    blockAgentSkills: {
      glossaryMap: {
        root: { glossary: "GLOSSARY.md", adr: "docs/adr" },
        "packages/app": { glossary: "packages/app/GLOSSARY.md" },
      },
    },
  },
});
```

### Maintainer: sync skills

To refresh the vendored Matt Pocock skills snapshot after upstream changes:

```bash
vp run @jaykingson/vite-plus-base#sync-skills
```

This clones [mattpocock/skills](https://github.com/mattpocock/skills) at the pinned ref in `skills-lock.json` and updates `template/src/blocks/blockAgentSkills/vendored/`.

## Usage

**Monorepo root** (`vite.config.ts`):

```ts
import { defineLintPreset, defineWorkspaceConfig, lintOverride } from "@jaykingson/vite-plus-base";

const reactLint = defineLintPreset({
  plugins: ["react"],
  rules: { "react/self-closing-comp": "error" },
});

export default defineWorkspaceConfig({
  lint: {
    overrides: [
      lintOverride(["apps/web/**", "packages/ui/**"], reactLint),
      lintOverride(["**/*.test.ts", "**/*.spec.ts"], {
        plugins: ["vitest"],
        rules: { "typescript/no-explicit-any": "off" },
      }),
    ],
  },
});
```

Globs are resolved from the root `vite.config.ts`, so use workspace paths such as `apps/web/**` and `packages/ui/**`. See the [vite-plus monorepo guide](https://viteplus.dev/guide/monorepo) for details.

**Library package**:

```ts
import { defineLibraryConfig } from "@jaykingson/vite-plus-base";

export default defineLibraryConfig({
  // Vite / pack / test config for this package
});
```

**App or custom package**:

```ts
import { defineConfig } from "@jaykingson/vite-plus-base";

export default defineConfig({
  // lighter shared defaults only
});
```

## Overriding defaults

| What you want to change            | How                                                                   |
| ---------------------------------- | --------------------------------------------------------------------- |
| Rules for one app or package       | `lint.overrides` via `lintOverride()` in the root config              |
| Formatting for one path            | `fmt.overrides` via `fmtOverride()` in the root config                |
| Shared lint preset without `files` | `defineLintPreset()` in a separate file, spread into `lintOverride()` |
| Global lint / fmt / run settings   | Pass a partial config to `defineWorkspaceConfig()`                    |
| One nested lint flag               | `lint: { options: { typeCheck: false } }` (deep-merged)               |
| Full control, no presets           | `defineVitePlusConfig()`                                              |

`lint.overrides` and `fmt.overrides` arrays are **appended** to any defaults. Other arrays (such as `lint.jsPlugins`) are replaced when you provide them.

For monorepos, prefer root `lint.overrides` / `fmt.overrides` over per-package `lint` or `fmt` blocks. `vp check` always uses the root lint and format settings.

## Composing presets

Split overrides into small modules and compose them in the root config:

```ts
// tooling/lint/react.ts
import { defineLintPreset } from "@jaykingson/vite-plus-base";

export const reactLint = defineLintPreset({
  plugins: ["react"],
  rules: { "react/self-closing-comp": "error" },
});
```

```ts
// vite.config.ts
import { defineWorkspaceConfig, lintOverride } from "@jaykingson/vite-plus-base";
import { reactLint } from "./tooling/lint/react";

export default defineWorkspaceConfig({
  lint: {
    overrides: [lintOverride(["apps/web/**"], reactLint)],
  },
});
```
