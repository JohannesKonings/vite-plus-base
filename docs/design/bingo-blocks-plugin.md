# Bingo plugins

Design only. `vp run bingo` does not load these plugins yet. Do not add a `vitePlusBase.blocks` marker and do not scan dependencies.

![Bingo plugins: config levels, one bingo run, and the DevTools dock](bingo-plugins.png)

Source: `docs/design/bingo-plugins.architecture.json`. The same drawing is `docs/design/bingo-plugins.svg`.

A toolbox ships one npm package, for example `cdk-toolbox`. Blocks live in that package, one folder per block, authored like create-typescript-app's `blockESLintPlugin.ts`. The package exports each block and one preset that collects them, from a subpath:

```ts
import { cdkToolbox, blockCdkPreflight } from "cdk-toolbox/bingo-blocks";
```

`cdk-toolbox/bingo-blocks` is the export the consumer imports. The preset is a function, `cdkToolbox()`, so it can take options the way a Vite plugin does.

## Config levels

| Helper                    | Status | Role                                                                                      |
| ------------------------- | ------ | ----------------------------------------------------------------------------------------- |
| `defineWorkspaceConfig`   | exists | Root. Repo-wide files: root `package.json`, CI, Renovate, agent docs.                     |
| `defineConfig`            | exists | Generic package config. Same role as Vite+'s `defineConfig`.                              |
| `defineLibraryConfig`     | exists | Package config plus the library defaults (pack, exports, publish checks). Keep this name. |
| `defineApplicationConfig` | new    | Package config plus the app defaults: shared defaults, no pack and no publish.            |

There is no `definePackageConfig`. Do not use `defineProject` (that name is Vitest's test project, re-exported by Vite+).

All four accept `bingo.plugins`. `defineWorkspaceConfig` keeps the `bingo` fields it already parses (`blockPackageJson`, `blockAgentSkills`, `blockGitHubActionsCI`).

```ts
// apps/cdk-app-ephemeral/vite.config.ts
export default defineApplicationConfig({
  bingo: {
    plugins: [cdkToolbox()],
  },
});
```

Workspace plugins write root files only. A plugin listed on a package config writes only into that package. `cdk-preflight` in `apps/cdk-app-ephemeral/vite.config.ts` updates that app's `package.json`, not the root and not a sibling app.

## Plugins shape

`bingo.plugins` is one plugin or an array, nested arrays allowed, the same shape as Vite's `plugins`. Falsy entries are skipped.

A plugin is a Stratum block, a Stratum preset, or a call that returns one (`cdkToolbox({ accounts: ["dev"] })`, `cdkPreflight()`). Options are arguments to that function. The first slice has no `[plugin, options]` tuple.

Merge order for one `vp run bingo` run:

1. Base preset blocks.
2. Workspace `bingo.plugins`, in listed order. A preset expands to its own block order.
3. Each package's `bingo.plugins`, in listed order, scoped to that package.

`exclude` runs after that expansion. It drops a block object by identity, or a string equal to `about.name`. A workspace `exclude` affects the root run. A package `exclude` affects that package's list only.

```ts
bingo: {
  plugins: [cdkToolbox()],
  exclude: [blockCdkPreflight],
}
```

Two blocks that declare different ranges for the same dependency name hit Stratum's mismatched-props error and the run fails. The message should name both blocks. The repository's existing specifier is not part of that conflict. It is applied later, when the dependency is written.

## Loading configs

Today the runner regex-parses `defineWorkspaceConfig({ bingo })` in the root `vite.config.ts` (`intakeWorkspaceBingo`). It never evaluates the module, so it cannot see an imported preset. Package configs are not read.

Vite+ evaluates one `vite.config.ts` when a command runs in that directory (`loadConfigFromFile`, bundler by default). `vp check` from the root does not load nested configs. Evaluating a config runs its imports and plugin factories. `defineWorkspaceConfig` builds the DevTools plugin there. `resolveConfig` is a second step and is what starts a command's real pipeline.

`vp run bingo` stays one root run. It reads the workspace globs, bundle-imports the root config and each package config that exists, and reads `bingo` from the exported object. It does not call `resolveConfig` and it does not start a dev server. Cost is one config bundle per `vite.config.ts`, once per run. Side effect: those modules evaluate. A config that throws fails the run and names the file. There is no regex fallback.

The helpers strip `bingo` before the object reaches Vite, and stash it on a non-enumerable symbol so this loader can still see it. `vp dev` and `vp pack` keep today's behavior. A package config must not import the root config. That would run workspace plugins twice and construct DevTools again.

Packages that only pass `pack` or `lint` to `defineLibraryConfig` are unchanged. `bingo` is optional.

## Dependency rule

Decided. A block declares that a dependency is used, with a range. The specifier already in the target `package.json` wins, including `catalog:` and a name that exists only under `dependencies`. The declared range is written only when the name is missing, and then as a `devDependency`. The block does not copy a `dependencies` entry into `devDependencies`.

## Manifest and DevTools

`vp run bingo` rewrites `.vite-plus-base/manifest.json` at the repo root. Commit it. Version 1:

```json
{
  "version": 1,
  "dependencies": [
    {
      "name": "aws-cdk-lib",
      "range": "^2.0.0",
      "level": "package",
      "package": "apps/cdk-app-ephemeral",
      "plugin": "cdk-toolbox",
      "block": "cdk-preflight",
      "status": "added"
    }
  ]
}
```

`level` is `workspace` or `package`. `package` is `.` for the root. `plugin` is the preset's `about.name` (the toolbox package name) or `inline` when the consumer listed a bare block. `block` is the slug of the block's `about.name`. `status` is `added` or `repo-owned`. Entries are sorted by package, name, plugin, block. Later versions may add `files` and `tasks`. Readers ignore unknown keys. The file is in the transition intake so a second run writes the same bytes.

The DevTools dock stays `id: vite-plus-base`, title `Vite+ Base`, `apply: "serve"`, rendered with `@vitejs/devtools` 0.9 `json-render`. One table for the manifest: package, plugin, block, declared range, current specifier from that package's `package.json`, status, drift. A declared name missing from that `package.json` is drift `missing`. A missing or unreadable manifest says to run `vp run bingo`.

## Public API

First release of this design, and not before it is approved:

- `defineApplicationConfig`.
- Optional `bingo.plugins` and `bingo.exclude` on `defineWorkspaceConfig`, `defineConfig`, `defineLibraryConfig`, and `defineApplicationConfig`.
- `@jaykingson/vite-plus-base/bingo` exports `base` and `blockPackageJson`. Toolbox code imports that subpath so the runner and the toolbox share one `blockPackageJson`.

That is a public API change. Adding `defineApplicationConfig` and the optional fields is compatible with existing configs. The `./bingo` export is new and has to stay stable once published.

Peer dependency for a toolbox: `@jaykingson/vite-plus-base` at `>=` the release that ships this API. Recommendation: that release is `0.1.0`, not a patch. The commitments for that version are the plugins shape, the existing-wins rule, manifest version 1, and `base.createBlock` / `base.createPreset` / `blockPackageJson({ properties: { devDependencies } })`. A later break to those gets a changelog note. This design PR does not bump the package version.

## Testing

A toolbox test imports its preset from the package source and produces it with `base` from `@jaykingson/vite-plus-base/bingo` against a temp directory. It does not load the toolbox repo's root `vite.config.ts` and it does not alias that file. The cdk-toolbox #4 approach (alias the root config so a test can see blocks) is not required.

An integration fixture is a small directory whose package `vite.config.ts` lists the preset, run with `vp run bingo`. That fixture is not the toolbox's own root config.

## Rollout

1. Approve this design.
2. Release `@jaykingson/vite-plus-base` with the API above.
3. Publish `cdk-toolbox` as one package, with `cdk-toolbox/bingo-blocks`.
4. Point `apps/cdk-account-setup`, `apps/cdk-app-ephemeral`, and `apps/cdk-app-non-ephemeral` at that subpath. They already depend on the toolbox with `workspace:*`. The import is the same one an external repo uses.
5. External consumers depend on the published package and list the preset in the app config.

## Open questions

1. Workspace plugins stay at the root in the first slice. They do not fan out into every package. A package opts in by importing the preset. [Issue #44](https://github.com/JohannesKonings/vite-plus-base/pull/44) is still the workspace escape hatch. Confirm that a package `exclude` does not cancel a root write.
2. #44 recommended string ids, plus `blockGitHubActionsCI.extraSteps`. This design uses `exclude` of a block or an `about.name`, and leaves `extraSteps` in #44. Confirm both, or keep #44's string-only exclude until a consumer imports base blocks.
3. A second block with the same `about.name`: later props win when the declared ranges match, and mismatched ranges throw. Confirm that override rule.
4. Ship the API as `0.1.0`. Confirm the minor bump.
5. Stash `bingo` on a symbol so Vite never sees it. Confirm that, against leaving an enumerable `bingo` key and ignoring it in Vite commands.
6. The branch has an `enforcedDevDependencies` override. Leave it out of the first API. Confirm.
