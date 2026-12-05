# Escape hatch

Proposal only. This note does not change `vp run bingo`, block output, or the public `bingo` config. It changes the boundary of that config, so the option below is for Johannes to pick before any implementation.

`vp` stays the only command. Consumers re-apply the base with `vp run bingo`. A block stays self-contained: no block-specific CLI flag. Toolbox repos (`cdk-toolbox`, `webapp-toolbox`) will later add their own blocks through a plugin handler. The hatch is the list that handler writes into, not a second template.

Pinned today (`pnpm-workspace.yaml`): `bingo@^0.16.2` (resolved 0.16.2 in the 0.0.7 lockfiles) and `bingo-stratum@0.11.1`. Latest published when this was written: `bingo@0.17.1`, `bingo-stratum@0.12.0` (peer `bingo@^0.17.0`). Renovate already has [#21](https://github.com/JohannesKonings/vite-plus-base/pull/21) and [#27](https://github.com/JohannesKonings/vite-plus-base/pull/27). The refinement types did not change between those releases (see [What Bingo already implements](#what-bingo-already-implements)).

## Problem

`vp run bingo` runs the Stratum template in transition mode and writes every file a preset block returns. Blocks that know how to merge do so in code. The others replace the whole file. There is no consumer switch to skip a block, add a step inside a generated file, or keep a region of a generated file.

### Rollout on 29 Nov 2026

1. [JohannesKonings/JohannesKonings.github.io#200](https://github.com/JohannesKonings/JohannesKonings.github.io/pull/200) (`@jaykingson/vite-plus-base` 0.0.3 → 0.0.7). The PR body records that bingo rewrote `.github/workflows/ci.yaml` and dropped `vp run prepare:check`. That step was put back by hand, so the committed diff does not show `ci.yaml`. On `main` the Check job is `vp install --frozen-lockfile`, then `vp run prepare:check`, then `vp check`. `prepare:check` generates `.content-collections`; without it, `vp check` fails. `.github/workflows/pr.yml` and `.github/workflows/websites.yml` are repo-owned. Bingo did not rewrite them. The PR only moved their `node-version` pins from `"24"` to `"26.13.1"` so they satisfy `engines.node`. The same run added `tsrs@7.1.0-beta.tsrs2` and changed `.vscode/settings.json` `"js/ts.tsdk.path"` from `./node_modules/typescript` to `./node_modules/tsrs/tsdk`.

2. That `tsrs` add and SDK path are one opt-out. A consumer may want the rest of the preset and not the TypeScript-native SDK. Today those writes live in `blockTypeScript` and `blockVSCode`, which the default preset always runs.

3. [JohannesKonings/tanstack-aws#155](https://github.com/JohannesKonings/tanstack-aws/pull/155) (0.0.6 → 0.0.7). The diff is `package.json` (`devEngines`, `engines.node`, the base pin) and `pnpm-lock.yaml` (pnpm 12.23.0, Node runtime 26.13.1, and peer ids for `@tanstack/react-start` that now resolve through `@voidzero-dev/vite-plus-core`). No workflow, `renovate.json`, or app source file changed. Repo CI is `.github/workflows/ci.yml`. The block writes `.github/workflows/ci.yaml`, so the `.yml` file was never a candidate. Deploy workflows were left alone. A local production build reordered `apps/webapp-admin/src/routeTree.gen.ts`; that file was restored and is not in the PR. Nothing in this diff needs a hatch. It shows the accidental one: a file whose path the preset does not produce is stable.

4. [cdk-toolbox](https://github.com/JohannesKonings/cdk-toolbox) `vite.config.ts` only sets `bingo.blockPackageJson.name` and `bingo.blockAgentSkills.glossaryMap`, plus `lint.ignorePatterns` for `dist/**` and `cdk.out/**`. Its Check job in `.github/workflows/ci.yaml` matches the preset (no extra step). Deploy and diff live in other files (`account-setup.yml`, `cdk-app-ephemeral.yml`, `_reusable-cdk-diff.yml`, `_reusable-cdk-deploy.yml`, and the rest of `.github/workflows/`). Those sibling workflows are the current way to hang CDK-specific CI off the base. A plugin handler would turn the repeated CDK bits into blocks; the hatch has to let a consumer drop one of those blocks. `jk` is private and not visible from this environment.

## What `vp run bingo` does

`defineWorkspaceConfig` strips `bingo` and registers one task: `vp exec vite-plus-base-bingo`, then `vp check --fix` (`packages/vite-plus-base/src/presets.ts`). The bin (`packages/vite-plus-base/template/bin/bingo.ts`) intakes the repo, calls `prepareOptions`, then `runTemplate` with `mode: "transition"`. It does not pass `refinements`. It does not read a Bingo config file.

`intakeWorkspaceBingo` (`packages/vite-plus-base/template/src/blocks/intake/intakeWorkspaceBingo.ts`) regex-parses `defineWorkspaceConfig({ bingo: { ... } })` in `vite.config.ts`. It requires `blockPackageJson.name`. It optionally reads `blockAgentSkills.glossaryMap` and `blockGitHubActionsCI.{emitRelease,auth,npmEnvironment}`. Anything else in that object is ignored. The parser cannot represent a block reference.

The other bin, `vite-plus-base-template`, calls Bingo's `runTemplateCLI`. That CLI does load `jaykingson-vite-plus-base.config.*` and forwards `refinements` (`readProductionSettings` names the file from the package name: strip `@`, replace `/` with `-`). Consumers do not run that bin. `vp run bingo` is the surface that has to grow the hatch.

Default preset blocks (`packages/vite-plus-base/template/src/presets/default.ts`): Package JSON, Renovate, Agent Skills, GitHub Actions CI, TypeScript, VS Code, Remove Files.

| Path                                  | On transition                                                                                                                                                                                                                                                |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `package.json`                        | Keeps existing keys. Overwrites `devEngines` and `engines` with the base defaults (0.0.7: pnpm `12.23.0`, Node `^26.13.1` / `>=26.13.1`). Merges `devDependencies` by name. `blockTypeScript` adds `tsrs` and `@types/node` only when those keys are absent. |
| `pnpm-workspace.yaml`                 | Rewrites the `minimumReleaseAge*` header. On a package workspace, keeps the other lines.                                                                                                                                                                     |
| `renovate.json`                       | Replaces the file. No intake.                                                                                                                                                                                                                                |
| `.github/workflows/ci.yaml`           | Replaces the file. `withPreviously` is a stub and returns the new YAML (`packages/vite-plus-base/template/src/blocks/files/withPreviously.ts`). `extraJobs` exists on the block and is not read from `vite.config.ts`.                                       |
| `.github/actions/prepare/action.yaml` | Replaces the file.                                                                                                                                                                                                                                           |
| `.vscode/settings.json`               | Deletes the keys the block owns, then writes its Vite+ and `tsrs` SDK keys, then spreads unknown keys back. An existing `js/ts.tsdk.path` loses.                                                                                                             |
| `.vscode/extensions.json`             | Unions recommendations.                                                                                                                                                                                                                                      |
| `AGENTS.md`                           | Patches the Agent skills section. Custom `###` subsections under that heading are kept.                                                                                                                                                                      |
| `docs/agents/*`, `GLOSSARY-MAP.md`    | Left in place on transition when the file already exists.                                                                                                                                                                                                    |
| `.agents/skills/**`                   | Replaced from the vendored skills.                                                                                                                                                                                                                           |
| Any other path                        | Left in place. `blockRemoveFiles` deletes a fixed list of legacy paths (`.github/workflows/ci.yml`, `release.yml`, CircleCI, Travis) via `find` in transition. That is why a hand-written `ci.yml` is not a safe long-term alias for `ci.yaml`.              |

Bingo writes a produced string with `writeFile`, which replaces that path (`applyFilesToSystem` in bingo 0.16.2). A creation entry may be `[contents, { previously }]` so the new path is written and the old paths are removed. This template does not use that form. Files the creation does not mention stay on disk. Excluding a block stops future writes. It does not delete what the block wrote last time.

```mermaid
flowchart LR
  vp["vp run bingo"] --> bin["vite-plus-base-bingo"]
  bin --> intake["intake vite.config.ts bingo key"]
  bin --> produce["runTemplate transition"]
  intake --> produce
  produce --> files["writeFile each produced path"]
  plugin["plugin handler later"] -.-> refinements
  consumer["consumer hatch"] -.-> refinements
  refinements["refinements passed to runTemplate"] -.-> produce
```

The dashed edges are the proposal. Today `refinements` is omitted, so the plugin handler and the consumer have nowhere to attach.

## Requirements

- One command: `vp run bingo`. No new flag per block.
- A consumer can skip a preset block, and can add data a block already knows how to accept (the `prepare:check` step is the case).
- A consumer can keep repo-owned files whose paths the preset does not produce. That already works. The hatch must not start owning those paths.
- Plugin blocks and consumer opt-outs share one list. A consumer can exclude a block a plugin added.
- The base repo runs the same runner. The first slice is covered by a template test here. The base does not need a fake exclude.
- Skipping a block stops updates to the files that block owns. That drift is the cost of the opt-out, and the docs have to say so.

## What Bingo already implements

Sources: [Stratum configuration](https://www.create.bingo/engines/stratum/details/configurations), [Configuration](https://www.create.bingo/configuration), `bingo-stratum@0.11.1` `lib/types/refinements.d.ts` and `lib/producers/{produceStratumTemplate,applyBlockRefinements}.js` (published types and the matching tag `bingo-stratum@0.11.1`).

`StratumRefinements` at 0.11.1 and in the bundled `bingo-stratum@0.12.0` `dist/index.d.mts`:

- `refinements.blocks.exclude` / `refinements.blocks.add` — block object identity, applied in `applyBlockRefinements` after the preset list. `exclude` runs last, so it removes a block even if disk inference or `add` put it back.
- `refinements.extensions` — props merged into a block. This is how `blockTypeScript` already adds `tsrs` to `blockPackageJson`: it returns `extensions: [blockPackageJson({ properties }) ]`.
- CLI booleans `--exclude-<slug>` and `--add-<slug>`, slugified from `about.name` (`typescript`, `vs-code`, `github-actions-ci`). `createStratumTemplate` adds them and comments that config files should use `refinements.blocks` instead of these flags. They are not a consumer surface for us.
- Config file `jaykingson-vite-plus-base.config.*`, loaded by `runTemplateCLI` / `readProductionSettings`, not by `vite-plus-base-bingo`. Presence of that file also forces Bingo's own CLI into transition mode.
- `createConfig` on the Stratum template. It is not exported from `@jaykingson/vite-plus-base`. Neither is `base` or any block. A consumer cannot import them.

`bingo@0.17.0` changelog is a CLI rename (`runTemplateCLI` → `runTemplateCli`), bundled entrypoints, and peer bumps (`bingo-fs@0.9.0`, `bingo-systems@0.10.0`). No refinement-shape change. Open [bingo#472](https://github.com/bingo-js/bingo/pull/472) would split an older addons API; it is not in 0.12.0. [bingo#347](https://github.com/bingo-js/bingo/issues/347) (infer excludes from disk) is still open. Transition does not treat a hand-edited file as an exclude.

## Options

### 1. Per-block opt-out

Pass `refinements.blocks.exclude` into the existing `runTemplate` call. Two ways to name the blocks:

String ids on the `bingo` key we already parse. The runner maps names to the preset blocks. This fits the regex intake and does not export `base`.

```ts
export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "johanneskonings.github.io" },
    exclude: ["TypeScript", "VS Code"],
  },
});
```

Native Bingo config, which can hold real block references. That needs a public export of `createConfig` and the blocks, and a second file next to `vite.config.ts`.

```ts
import { blockTypeScript, blockVSCode, createConfig } from "@jaykingson/vite-plus-base/bingo";

export default createConfig({
  refinements: {
    blocks: { exclude: [blockTypeScript, blockVSCode] },
  },
});
```

`blockTypeScript` and `blockVSCode` are a pair for the github.io case. Excluding only VS Code leaves `tsrs` in `devDependencies`. Excluding only TypeScript leaves `js/ts.tsdk.path` pointed at `tsrs`.

Plugin handler: it appends blocks to `refinements.blocks.add` in-process, before produce. `exclude` is applied after `add`, so a consumer string or block reference drops a plugin block by `about.name`. The handler does not grow its own skip list.

Upgrade: the next `vp run bingo` skips that block's writes. `tsrs` and the SDK path stay until someone removes them. The rest of the preset still updates. A later base change inside an excluded block never arrives.

Cost: the string form touches `bingoConfigSchema`, `intakeWorkspaceBingo`, and `template/bin/bingo.ts` (build the refinement and pass it). Tests in `packages/vite-plus-base/tests`. The native-file form also exports blocks and teaches the bin to import `jaykingson-vite-plus-base.config.*` without switching the bin over to the interactive CLI (`prepare` disk-inference and prompts stay as they are).

This option does not put `prepare:check` back. Excluding GitHub Actions CI drops the whole Check workflow.

### 2. Block extension points

Blocks declare the holes a caller can fill. Bingo already merges `refinements.extensions` into block props. `blockGitHubActionsCI` almost has this: `extraJobs` is a Zod prop, `createCiWorkflow` appends those jobs, and intake never sets it from config.

`prepare:check` has to run inside the Check job, after install and before `vp check`. A sibling job does not share the workspace step list. The prop that matches the rollout is a step list inserted there:

```ts
export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "johanneskonings.github.io" },
    blockGitHubActionsCI: {
      extraSteps: [{ run: "vp run prepare:check" }],
    },
  },
});
```

Proposed placement: after `vp install --frozen-lockfile`, before `vp check`. `extraJobs` can be wired in the same intake for jobs that are actually separate (a plugin's deploy job belongs in its own workflow file, not here).

Plugin handler: a toolbox block returns `extensions: [blockGitHubActionsCI({ extraSteps })]`, the same shape `blockTypeScript` uses for `blockPackageJson`. Consumer `extraSteps` and plugin `extraSteps` need a defined concat order (plugin, then consumer).

Upgrade: the steps are re-applied on every run, so they do not rot inside `ci.yaml`. The base still owns the rest of the job. A base change that inserts its own step in that slot has to keep the consumer steps in a stable place.

Cost: one new optional field on `blockGitHubActionsCIConfigSchema` (public type), the intake parser, and `createCiWorkflow`. `extraJobs` is already implemented inside the block; wiring it through intake is smaller and does not fix github.io. Dogfood is a template test that renders `prepare:check` into the Check job. This repo's own workflow does not need the step.

### 3. Per-file ownership or managed regions

Mark a region inside a generated file and preserve the rest. `withPreviously` was sketched for CTA's "replace only when the old file matches a known shape" and currently returns the new contents. Bingo's `previously` metadata (since bingo 0.13.0, present in 0.16.2 `applyFilesToSystem`) records old paths to delete after a rename. It is not a merge.

```yaml
# ci.yaml — illustrative, not a proposed syntax to adopt lightly
jobs:
  check:
    steps:
      - run: vp install --frozen-lockfile
      # vite-plus-base:owned
      - run: vp check
      # vite-plus-base:end
      - run: vp run prepare:check
```

Plugin handler: every plugin that writes into a shared file (`package.json`, `ci.yaml`) must use the same marker format. Two owners of one region need a merge rule. `package.json` is already merged in `blockPackageJson` without markers.

Upgrade: owned regions update; unmarked text stays. A consumer edit inside an owned region is wiped. A base edit that moves the markers drops the consumer text on the next run. Drift shows up as a silent delete.

Cost: a merge implementation for every file we mark, starting with `ci.yaml`, plus tests for conflict, missing markers, and transition from today's unmarked files. Largest of the four, and it fights the model that a block returns the whole file. Not the first slice.

### 4. Local override blocks in the consumer repo

Bingo's documented custom block: `base.createBlock`, then `refinements.blocks.add`. The block can return `files` and `extensions`. The Stratum docs show both ([custom blocks](https://www.create.bingo/engines/stratum/details/configurations#custom-blocks)).

```ts
import { base, blockGitHubActionsCI, createConfig } from "@jaykingson/vite-plus-base/bingo";

export const blockPrepareCheck = base.createBlock({
  about: { name: "Prepare check" },
  produce: () => ({
    extensions: [blockGitHubActionsCI({ extraSteps: [{ run: "vp run prepare:check" }] })],
  }),
});

export default createConfig({
  refinements: { blocks: { add: [blockPrepareCheck] } },
});
```

That example needs option 2's `extraSteps`. A local block cannot reach into another block's file output except through extensions. It can add a new file, which is what sibling workflows already do without a block.

Plugin handler: same `blocks.add` list. Order is preset, then plugins, then the consumer's local blocks, then `exclude`. A local block that re-implements a plugin block will drift from the plugin; the consumer should extend the plugin block instead.

Upgrade: the local block is re-run every time, so its own output stays. It does not track changes inside a preset block it replaced. Shipping `base` makes the block API public: prop renames become breaking.

Cost: a new export (`base`, blocks, `createConfig`), the bin loading a config module, and a decision that this module is supported. The regex parser in `vite.config.ts` cannot load it. This is the right hatch for a repo that wants a real block, and it is more API than the 0.0.7 cases need.

## Recommendation

Ship options 1 and 2 as one slice. Leave 3. Treat 4 as a later export, because local blocks are just `blocks.add` once `base` is public, and github.io does not need that yet.

First slice, string ids and one CI hole, still only `vp run bingo`:

- `bingo.exclude: string[]` mapped onto preset `about.name` and passed as `refinements.blocks.exclude`.
- `bingo.blockGitHubActionsCI.extraSteps` inserted after install and before `vp check`.
- No new CLI flag. Do not switch the bin to `runTemplateCLI`.
- Tests: exclude drops the `tsrs` devDependency and the SDK path; `extraSteps` renders `vp run prepare:check` and still renders `vp check`. Run `vp run bingo` in this repo and confirm the base workflow is unchanged when both fields are absent.
- Docs in the package README once the fields exist. This note stays the decision record.

Defer the native `jaykingson-vite-plus-base.config.ts` until a consumer must pass a block object (option 4 or a plugin block that is not in the preset). Until then, one config object in `vite.config.ts` is the consumer surface, and the plugin handler appends to the same refinement structure in memory.

Do not wait on bingo 0.17 for this slice. The refinement objects are the same. Take 0.17 when Renovate's PRs land; the bin already calls `runTemplate`, which kept its name.

## Decisions needed

1. String ids on `bingo.exclude` in `vite.config.ts`, or a Bingo config file of block references? The recommendation is string ids until a consumer must import `base`.
2. Are TypeScript and VS Code one opt-out? The recommendation is to document them as a pair, and not merge the blocks in the first slice.
3. Is `extraSteps` after install and before `vp check` the slot? Wiring `extraJobs` in the same slice is optional and does not fix github.io.
4. May the first slice add those two fields to the exported `bingoConfigSchema`? That is the public config change.
5. Plugin order: preset, then handler `blocks.add`, then consumer `exclude` and consumer `extraSteps` last. Confirm before the handler is designed.
6. Sibling workflow files stay outside the preset. Confirm we will not teach the CI block to ingest every file under `.github/workflows/`.
7. `jk` was not readable here. If it diverges inside `ci.yaml` or `package.json` in a way options 1 and 2 cannot express, that is the case that would reopen option 3.
