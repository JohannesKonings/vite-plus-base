# Bingo plugins

`vp run bingo` loads `bingo.plugins`. Any library can export a block plugin. vite-plus-base does not depend on a particular plugin, and it does not scan dependencies. Do not add a `vitePlusBase.blocks` marker.

![Plugin contract: the create catalog, setup, and plugin packages](bingo-plugins.png)

Source: `docs/design/bingo-plugins.architecture.json`. The same drawing is `docs/design/bingo-plugins.svg`. It shows `@jaykingson/create` feeding `vp create`, and the base loading `<package>/vite-plus-base` from a stack of plugin packages (`Plugin packages (1..n)`, each a `definePlugin` default export). Two offset cards behind that label are drawn in the SVG. There is no known-plugin list and no short id.

vite-plus-base holds the general repo settings: lint, fmt, TypeScript, CI, Renovate, hooks, and skills. A plugin package holds domain deps, tasks, and files. Two sketches, not product names:

- `example-plugin` exports one app's deps, tasks, and files.
- a second plugin exports another app's deps, tasks, and files.

`vp run bingo` combines those blocks with the base blocks. A plugin package is one npm package. Blocks live in that package, one folder per block, authored like create-typescript-app's `blockESLintPlugin.ts`. The package default-exports a `VitePlusBasePlugin` from `<package>/vite-plus-base`. Setup writes that preset into `bingo.plugins`:

```ts
import examplePlugin from "@example/example-plugin/vite-plus-base";
import anotherPlugin from "@example/another-plugin/vite-plus-base";
```

`preset` is a preset object or a function of create-time options, the same way a Vite plugin takes options. See [Plugin package contract](#plugin-package-contract).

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
// vite.config.ts (workspace)
export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "repo" },
    plugins: [examplePlugin.preset(), webappBlocks()],
  },
});

// apps/web/vite.config.ts
export default defineApplicationConfig({
  bingo: { plugins: [webappBlocks()] },
});

// packages/lib/vite.config.ts
export default defineLibraryConfig({
  bingo: { plugins: [examplePlugin.preset()] },
});
```

Workspace plugins write root files only. A plugin listed on a package config writes only into that package. An example-plugin block in `packages/lib/vite.config.ts` updates that library, not the root and not `apps/web`.

## Plugins shape

`bingo.plugins` is one plugin or an array, nested arrays allowed, the same shape as Vite's `plugins`. Falsy entries are skipped.

A plugin is a Stratum block, a Stratum preset, or a call that returns one (`examplePlugin.preset({ owner: "ada" })`, `blockWebapp()`). Options are arguments to that function. The first slice has no `[plugin, options]` tuple.

Merge order for one `vp run bingo` run:

1. Base preset blocks.
2. Workspace `bingo.plugins`, in listed order. A preset expands to its own block order.
3. Each package's `bingo.plugins`, in listed order, scoped to that package.

`exclude` runs after that expansion. It drops a block object by identity, or a string equal to `about.name`. A workspace `exclude` affects the root run. A package `exclude` affects that package's list only.

```ts
bingo: {
  plugins: [examplePlugin.preset(), webappBlocks()],
  exclude: [blockWebapp],
}
```

Two blocks that declare different ranges for the same dependency name hit Stratum's mismatched-props error and the run fails. The message should name both blocks. The repository's existing specifier is not part of that conflict. It is applied later, when the dependency is written.

## Loading configs

Today the runner regex-parses `defineWorkspaceConfig({ bingo })` in the root `vite.config.ts` (`intakeWorkspaceBingo`). It never evaluates the module, so it cannot see an imported preset. Package configs are not read.

Vite+ evaluates one `vite.config.ts` when a command runs in that directory (`loadConfigFromFile`, bundler by default). `vp check` from the root does not load nested configs. Evaluating a config runs its imports and plugin factories. `defineWorkspaceConfig` builds the DevTools plugin there. `resolveConfig` is a second step and is what starts a command's real pipeline.

`vp run bingo` stays one root run. It reads the workspace globs, imports the root config and each package config that exists in this process, and reads `bingo` from the symbol on the exported object. It does not call `resolveConfig` and it does not start a dev server. Importing in-process keeps each block the same object the plugin created, so a `blockPackageJson` extension still reaches the base block. A bundled copy would not. A config that throws fails the run and names the file. There is no regex fallback for plugins. The regex intake remains for `blockPackageJson` and the other base options.

The helpers strip `bingo`, `apps`, and `packages` before the object reaches Vite, and stash `bingo` and the registry on non-enumerable symbols so this loader can still see them. `vp dev` and `vp pack` keep today's behavior. A package config must not import the root config. That would run workspace plugins twice and construct DevTools again.

Packages that only pass `pack` or `lint` to `defineLibraryConfig` are unchanged. `bingo` is optional.

## Workspace registry

`defineWorkspaceConfig` takes `apps` and `packages` beside `bingo`. An app is `apps/<name>` and its entry is `{}`. A library is `packages/<name>` and its entry is `{ public: true }` or `{ public: false }`. The option types are `WorkspaceAppEntry`, `WorkspacePackageEntry`, and `WorkspaceRegistry`, with `workspaceAppEntrySchema`, `workspacePackageEntrySchema`, and `workspaceRegistrySchema`.

A plugin contributes the same maps. `directories` entries that are exactly `apps/<name>` or `packages/<name>` are included (`public: false` for a package). Explicit `apps` and `packages` on that plugin overwrite the directory inference for the same name. `vp run bingo` merges plugin registries in package-name order, then the root registry. The root entry wins on the same name.

`check-packages` (`vp run check-packages`, inside root `check-all`) fails when the workspace and that registry disagree. `vp run bingo` writes `private` from the registry. `blockChangesets` runs when the merged registry has a public package.

## Dependency rule

Decided. A block declares that a dependency is used, with a range. The specifier already in the target `package.json` wins, including `catalog:` and a name that exists only under `dependencies`. The declared range is written only when the name is missing, and then as a `devDependency`. The block does not copy a `dependencies` entry into `devDependencies`.

## Manifest and DevTools

`vp run bingo` rewrites `.vite-plus-base/manifest.json` at the repo root. Commit it. Version 1:

```json
{
  "version": 1,
  "dependencies": [
    {
      "name": "webapp-kit",
      "range": "^1.0.0",
      "level": "package",
      "package": "apps/web",
      "plugin": "block plugin lib (e.g. webapp provider)",
      "block": "webapp",
      "status": "added"
    }
  ]
}
```

`level` is `workspace` or `package`. `package` is `.` for the root. `plugin` is the preset's `about.name` (the plugin package name) or `inline` when the consumer listed a bare block. `block` is the slug of the block's `about.name`. `status` is `added` or `repo-owned`. Entries are sorted by package, name, plugin, block. Later versions may add `files` and `tasks`. Readers ignore unknown keys. The file is in the transition intake so a second run writes the same bytes.

The DevTools dock stays `id: vite-plus-base`, title `Vite+ Base`, `apply: "serve"`, rendered with `@vitejs/devtools` 0.9 `json-render`. One table for the manifest: package, plugin, block, declared range, current specifier from that package's `package.json`, status, drift. A declared name missing from that `package.json` is drift `missing`. A missing or unreadable manifest says to run `vp run bingo`.

## Public API

First release of this design, and not before it is approved:

- `defineApplicationConfig`.
- Optional `bingo.plugins` and `bingo.exclude` on `defineWorkspaceConfig`, `defineConfig`, `defineLibraryConfig`, and `defineApplicationConfig`.
- `@jaykingson/vite-plus-base/bingo` exports `base` and `blockPackageJson`. Plugin code imports that subpath so the runner and the plugin package share one `blockPackageJson`.

That is a public API change. Adding `defineApplicationConfig` and the optional fields is compatible with existing configs. The `./bingo` export has to stay stable once published.

Peer dependency for a plugin lib: `@jaykingson/vite-plus-base` at `>=` the release that ships this API. Johannes still decides whether that release is `0.1.0`. This implementation bumps the patch. The commitments for a `0.1.0` would be the plugins shape, the existing-wins rule, manifest version 1, and `base.createBlock` / `base.createPreset` / `blockPackageJson({ properties: { devDependencies } })`.

## Plugin package contract

Approved 2026-12-05. The base defines one plugin interface and does not name any plugin package.

```ts
import { definePlugin } from "@jaykingson/vite-plus-base";
import { base } from "@jaykingson/vite-plus-base/bingo";

const notes = base.createBlock({
  about: { name: "Example notes" },
  produce() {
    return { files: { "EXAMPLE.md": "# Example\n" } };
  },
});

const examplePlugin = definePlugin({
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

export default examplePlugin;
```

`definePlugin` keeps the authored `preset`. A function preset stays callable with that plugin's option keys, which is what the generated `binding.preset({ ... })` typechecks against. Annotating the result as `VitePlusBasePlugin` widens the function. The stored plugin type uses a bivariant `VitePlusBasePluginPresetFunction`, so the narrower function still satisfies `VitePlusBasePlugin` at the loader.

| Field         | Role                                                                                                                                                                                           |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apiVersion`  | `1`. Any other value fails with the supported version in the error.                                                                                                                            |
| `id`          | Flag-safe slug. Not the package name.                                                                                                                                                          |
| `description` | Shown in the setup multiselect.                                                                                                                                                                |
| `blocks`      | Blocks this plugin owns. The contract test produces these.                                                                                                                                     |
| `preset`      | A preset object, or a function of the resolved create-time options. Setup writes it on `bingo.plugins`. Same block and preset shape the runner already merges.                                 |
| `directories` | Repo-relative package directories setup creates. Default `[id]`. `.` is the root workspace config. `packages/...` uses `defineLibraryConfig`. Every other path uses `defineApplicationConfig`. |
| `options`     | Create-time string prompts. Each entry has `type: "string"`, `message`, and an optional `default`.                                                                                             |

`blocks` and `preset` stay Stratum blocks and presets (`base.createBlock`, `base.createPreset`). Options are arguments to the preset function.

### Package layout

The package default-exports that object from the subpath `<package>/vite-plus-base` and peers the base:

```json
{
  "name": "@example/example-plugin",
  "type": "module",
  "exports": {
    "./vite-plus-base": "./dist/index.js"
  },
  "peerDependencies": {
    "@jaykingson/vite-plus-base": ">=0.0.19"
  }
}
```

`--plugins` takes full package names. The base resolves `<package>/vite-plus-base` from the repository after install. It does not keep a list of packages.

```bash
vp create @jaykingson:monorepo -- --plugins @example/example-plugin --example-plugin.owner ada
```

Flag shape: `--<plugin-id>.<option> <value>` or `--<plugin-id>.<option>=<value>`. A terminal that omits the flag prompts with `message`, and uses `default` when the answer is blank. A non-terminal run uses `default`, or fails and names the flag when there is no default. `--no-plugins` selects none.

The interactive multiselect reads `createConfig.plugins` from `@jaykingson/create` (`name` plus `description`). An empty list, or a missing manifest, asks for comma-separated package names instead.

File paths a block writes are package-relative (`EXAMPLE.md`, `src/index.ts`) because bingo runs inside each declared directory. A repo-relative path must already sit under one of `directories`. `..`, absolute paths, and `apps/` or `packages/` paths outside those directories fail the contract test.

### Release age

The pnpm and Renovate minimum-release-age exclude list is derived on every bingo run. It is `@jaykingson/vite-plus-base` plus every package imported as `<package>/vite-plus-base` from the root config and from workspace package configs. Nothing else is listed.

### Contract test

Plugin repos import the checker from `@jaykingson/vite-plus-base/testing`, not the main entry. The main entry stays the config API. The checker pulls in no test runner.

```ts
import { assertPluginContract } from "@jaykingson/vite-plus-base/testing";
import { fileURLToPath } from "node:url";

import plugin from "./src/plugin.ts";

await assertPluginContract(plugin, {
  packageRoot: fileURLToPath(new URL("..", import.meta.url)),
});
```

`assertPluginContract` checks the object against `VitePlusBasePlugin` (including `apiVersion`), checks the peer dependency and the `./vite-plus-base` export when `packageRoot` is set, and produces each block. A file outside the declared directories throws `PluginContractError`.

## Testing

A plugin test imports its preset from the package source and produces it with `base` from `@jaykingson/vite-plus-base/bingo` against a temp directory. It does not load the plugin repo's root `vite.config.ts` and it does not alias that file. Aliasing the root config so a test can see blocks is not required.

An integration fixture is a small directory whose package `vite.config.ts` lists the preset, run with `vp run bingo`. That fixture is not the plugin package's own root config.

## Rollout

1. Release the base package with the API above.
2. Publish a plugin package, with a `vite-plus-base` subpath (`definePlugin`, peer dependency on this package).
3. Point that lib's own apps and libraries at that subpath. They already depend on it with `workspace:*`. The import is the same one an external repo uses.
4. External consumers depend on the published package and list the preset in the workspace, application, or library config.

## Decisions

These were the open questions. The implementation uses the recommended answers:

1. Workspace plugins write root files only. They do not fan out. A package `exclude` does not cancel a root write. [Issue #44](https://github.com/JohannesKonings/vite-plus-base/pull/44) stays the workspace escape hatch.
2. `exclude` accepts a block or its `about.name`, which lines up with #44's string ids. `extraSteps` stays in #44.
3. A later block with the same `about.name` replaces the earlier one when the declared ranges match. Different ranges for one name throw, and the message names both blocks.
4. `0.1.0` is still Johannes's call. This change ships as a patch.
5. The helpers stash `bingo` on a symbol. Vite does not see it.
6. `enforcedDevDependencies` stays out of this API.
