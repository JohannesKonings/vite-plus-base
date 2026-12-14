# Escape hatch

Proposal only. This note does not change `vp run bingo`, block output, or the package version. The mechanism is [Bingo refinements](https://create.bingo/build/faqs/#refinements): runtime values a consumer passes by import, which Zod options and CLI flags cannot hold. Stratum's shape is [`refinements.blocks`](https://create.bingo/engines/stratum/details/configurations#blocks) (`add`, `exclude`) and [`refinements.extensions`](https://create.bingo/engines/stratum/details/configurations#extensions).

`vp` stays the only command. Consumers re-apply with `vp run bingo`. A plugin is the shareable form of a block. Refinements are the per-repo form. Both use the same block contract.

Pinned in `pnpm-workspace.yaml`: `bingo@^0.16.2`, `bingo-stratum@0.11.1`. `StratumRefinements` in that pin is `blocks.add`, `blocks.exclude`, and `extensions`. bingo-stratum 0.9.0 renamed the old `addons` API: the schema a block declares is `props`, and the values a caller passes are `extensions`. This note calls a declared slot an addon and uses those current names for the calls.

## Cases

1. A consumer needs a step in the generated Check job. [JohannesKonings/JohannesKonings.github.io#200](https://github.com/JohannesKonings/JohannesKonings.github.io/pull/200) put `vp run prepare:check` back by hand after bingo rewrote `.github/workflows/ci.yaml`. On current main the Check job is `vp install --frozen-lockfile`, then `vp run check-all`, then the build command (`packages/vite-plus-base/template/src/blocks/blockGitHubActionsCI/workflows/createCiWorkflow.ts`). `prepare:check` has to run after install and before that check step.

2. A consumer wants a forced-in tool gone. `blockTypeScript` (`about.name` `"TypeScript"`) writes the `tsrs` pin and removes a direct `typescript` dependency. `blockVSCode` (`about.name` `"VS Code"`) writes `js/ts.tsdk.path` at the `tsrs` SDK. Dropping the tool is `blocks.exclude` of those blocks, or exclude plus `blocks.add` of a replacement. Excluding one leaves the other write in place.

A path the preset does not produce stays on disk. Excluding a block stops later writes of that block. The files it wrote last time stay until someone removes them.

## Refinements

The consumer writes `bingo.refinements` on the existing `bingo` key. Values are imported block objects. Stratum's `applyBlockRefinements` adds and excludes by object identity (`Set`), so a string id does not match.

### `blocks.exclude`

Turns off a preset block or a plugin block. The consumer imports the block.

```ts
import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";
import { blockTypeScript, blockVSCode } from "@jaykingson/vite-plus-base/bingo";

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "example" },
    refinements: {
      blocks: { exclude: [blockTypeScript, blockVSCode] },
    },
  },
});
```

Those block exports are part of [open decision (a)](#open-decisions). `blockPackageJson` is the only preset block on that subpath today.

### `blocks.add`

The consumer adds its own blocks. Each one is created with the same `base.createBlock` the preset and plugins use: `about`, `produce`, and `intake` when the block reads the repo. Replacing a block is exclude plus add.

```ts
import { base } from "@jaykingson/vite-plus-base/bingo";

const notes = base.createBlock({
  about: { name: "Example notes" },
  produce() {
    return { files: { "EXAMPLE.md": "# Example\n" } };
  },
});
```

`refinements.blocks.add: [notes]` appends `notes` after the preset and plugin blocks.

### Addons

A block that wants a declared slot puts it on its `props` schema. Callers fill it through refinements.

The first slot is `extraSteps` on `blockGitHubActionsCI`. The block already takes `extraJobs` as a prop and does not read it from `vite.config.ts`. `extraSteps` is the Check-job slot: after `vp install --frozen-lockfile`, before `vp run check-all`. The github.io case is one entry, `{ run: "vp run prepare:check" }`.

```ts
import { blockGitHubActionsCI } from "@jaykingson/vite-plus-base/bingo";

refinements: {
  extensions: [
    blockGitHubActionsCI({
      extraSteps: [{ run: "vp run prepare:check" }],
    }),
  ],
}
```

A block added with `blocks.add` can return the same call from `produce` (`extensions: [blockGitHubActionsCI({ extraSteps })]`). `produceBlocks` spreads `refinements.extensions` onto intake props before any block runs; a later entry in that array replaces an earlier `extraSteps` for the same block. Array props that blocks return from `produce` then concatenate (`mergePropsIfUpdated`), new elements after the ones already stored. Which other blocks grow a slot is [open decision (b)](#open-decisions).

## Order and where it is read

```mermaid
flowchart LR
  preset["1. Preset blocks"] --> plugins["2. Plugin blocks"]
  plugins --> refine["3. Consumer refinements"]
  refine --> produce["producePreset"]
```

Proposed order for one scope: the default preset's blocks, then blocks from that config's `bingo.plugins`, then the consumer's `bingo.refinements`. `blocks.exclude` removes by identity. `blocks.add` appends. `extensions` fill addon props as above.

### What the runner does today

`vp run bingo` is `vite-plus-base-bingo`, which calls `runBingo` in transition mode (`packages/vite-plus-base/template/run.ts`, `template/src/plugins/run-bingo.ts`). It does not call Bingo's `runTemplateCLI`.

Two readers see the `bingo` key in `vite.config.ts`:

1. `loadBingoConfig` imports the file in this process. A function export is called with `{ command: "serve", mode: "development" }`. `defineWorkspaceConfig`, `defineConfig`, `defineLibraryConfig`, and `defineApplicationConfig` take `bingo` off the object Vite receives and stash it on `Symbol.for("@jaykingson/vite-plus-base/bingo")` (`src/bingo-options.ts`). The runner reads `plugins` and `exclude` from that symbol. An import in the config is evaluated, so a block object is the same object the preset or plugin created. `refinements` is not read. Vite's `resolveConfig` is not called.

2. `intakeWorkspaceBingo` (`template/src/blocks/intake/intakeWorkspaceBingo.ts`) regex-parses the text of the root `defineWorkspaceConfig({ ... })`. When a `bingo` object is present, `blockPackageJson.name` is required. It also reads `blockAgentSkills.glossaryMap` and `blockGitHubActionsCI.{emitRelease,auth,npmEnvironment}`. `base.prepare` and the blocks call this against the intake file map. The parse cannot see imports. Package `vite.config.ts` files are not regex-parsed.

`mergePluginBlocks` builds the list the workspace run produces: preset blocks (`template/src/presets/default.ts`), then `bingo.plugins` in listed order (a preset expands to its blocks; falsy entries are skipped), then `bingo.exclude`. That exclude drops a block whose `about.name` equals a string, or a block that is the same object. A later block with the same `about.name` replaces the earlier one when declared dependency ranges match. Package scopes skip the preset (`includeBase: false`) and run only when that package config has `plugins` or `exclude`.

`producePreset` then runs that list. The workspace call passes `refinements: undefined`. A package call passes one internal extension, `blockPackageJson({ properties: { packageOnly: true } })`, so a plugin block does not write a nested `pnpm-workspace.yaml`. Consumer extensions would join that list.

The proposed read is the in-process stash: `bingo.refinements` on the root config for the workspace run, and on a package config for that package's run. The regex intake stays the reader for `blockPackageJson`, `blockAgentSkills`, and the CI flags it already parses. Confirming this order and location is [open decision (c)](#open-decisions).

## Base

A [Stratum base](https://create.bingo/engines/stratum/concepts/bases/) is the shared options object. Blocks and presets created from it see those options. `prepare()` fills defaults.

This template creates that base with `createBase` in `packages/vite-plus-base/template/src/base.ts`. The option schema is `directory`, `name`, `packageData`, `glossaryMap`, and `pluginPackages`. `prepare` reads `package.json` and `intakeWorkspaceBingo`. It defaults `name` from `options.name`, then `package.json`, then the directory basename. It defaults `glossaryMap` from `options.glossaryMap`, then `bingo.blockAgentSkills.glossaryMap`. `pluginPackages` is the list the runner derived from `<package>/vite-plus-base` imports.

`runBingo` calls that `prepare` once per scope and passes the result as `options` into `producePreset`. Every block in the run receives those options, including blocks appended by `refinements.blocks.add`.

Plugins already build blocks from this base. `@jaykingson/vite-plus-base/bingo` exports it (`src/bingo.ts`) and `blockPackageJson`. The plugin contract (`definePlugin`, default export from `<package>/vite-plus-base`) stores a preset the author built with `base.createBlock` / `base.createPreset`. `definePlugin` does not create a base. The published type of the export is `Base<AnyShape>`, so the option schema is widened away.

Consumer blocks use that same `base.createBlock`. They then share this base's options and `prepare` defaults with preset blocks and plugin blocks. `createPreset` stores the base on the preset. The [createPreset docs](https://create.bingo/engines/stratum/apis/create-base) require the blocks in a preset to come from that same root base. `createBlock` does not record which base created a block, and `createPreset` does not check origin; the shared contract is the options type and this single `prepare`.

bingo-stratum 0.11.1 does not offer a way to extend or compose bases. `createBase` returns one object whose methods are `createBlock`, `createPreset`, and `createStratumTemplate` (`packages/bingo-stratum/src/creators/createBase.ts`, `src/index.ts`). The bases and createBase docs describe that one object. They do not describe a second base inheriting options. Plugin-specific options stay on `definePlugin`'s `options` (create-time string flags, `--<plugin-id>.<option>`).

Open decision (a) is to export this existing base and its option types as public API. It is not a new base.

## Plugins and refinements

A plugin package default-exports `definePlugin(...)` from `<package>/vite-plus-base` and peers `@jaykingson/vite-plus-base`. The base does not keep a plugin list. Setup writes the plugin's `preset` onto `bingo.plugins`. `vp run bingo` imports that config and merges the preset's blocks after the base preset.

A refinement is the same block, written in one repo's `vite.config.ts` because the config is TypeScript and can import the block. A plugin is what another repo can depend on. `example-plugin` is the shareable shape. A one-repo notes file or a one-repo `extraSteps` list is a refinement.

## Considered and rejected

- **String-id opt-out.** `refinements.blocks.exclude` takes the imported block, which is the object Stratum puts in its set. Today's `bingo.exclude` also accepts an `about.name` string inside `mergePluginBlocks`; that string is a second name the regex parser would have to keep aligned with the block.
- **Declared holes on the parsed `bingo` object.** The addon is the block's `props` field, filled by `refinements.extensions`. `extraSteps` does not need a parallel key next to `blockGitHubActionsCI.auth` in the regex intake.
- **Managed regions.** Out of scope. The block still returns the whole file. An addon, or a replacement block from exclude plus add, carries the consumer change as data the producer merges.
- **Local blocks in a second Bingo config file.** `refinements.blocks.add` is that block, created with `base.createBlock`, on the `bingo` key the runner already imports.

## Open decisions

(a) Export the existing base, and the option types inferred from its schema, as public API from `@jaykingson/vite-plus-base/bingo`. Plugins already import the widened `Base<AnyShape>` export and call `createBlock`. Consumers need the real options type for the same call. Preset blocks a refinement names (`blockGitHubActionsCI`, `blockTypeScript`, `blockVSCode`) are not on that subpath today; `blockPackageJson` is.

(b) Which blocks grow an addon slot beyond GitHub Actions CI. The first slot is `extraSteps` on that CI block, inserted after `vp install --frozen-lockfile` and before `vp run check-all`.

(c) Confirm the order and the location. Order: preset blocks, then plugin blocks from configured `bingo.plugins`, then consumer refinements. Location: `bingo.refinements` on the stashed `bingo` key. The root `vite.config.ts` applies to the workspace run. A package `vite.config.ts` applies to that package's run. The package-only `blockPackageJson` extension stays, and consumer extensions join it.
