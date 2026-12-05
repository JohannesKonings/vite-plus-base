# vite-plus-base

Shared Vite+ monorepo base for side projects. Ships `@jaykingson/vite-plus-base`, an opinionated wrapper around vite-plus for apps and libraries.

## Quick start

```bash
vp install
vp check
vp run -r build
vp run -r test
vp run devtools
```

`vp run devtools` starts the workspace-root dev server and prints the Vite DevTools URL at `/__devtools/`. The task and plugin come from `defineWorkspaceConfig`. The Vite Task panel lists this repo's `vp run` tasks. See [docs/agents/devtools.md](docs/agents/devtools.md).

## Layout

| Path                      | Package                                                                            |
| ------------------------- | ---------------------------------------------------------------------------------- |
| `packages/vite-plus-base` | `@jaykingson/vite-plus-base` — config API, Bingo template, and the `vp create` bin |
| `packages/create`         | `@jaykingson/create` — `createConfig.templates` index for `vp create @jaykingson`  |

## Create a repository

```bash
vp create @jaykingson
vp create @jaykingson:monorepo
```

`@jaykingson/create` lists the `monorepo` template as `@jaykingson/vite-plus-base`. Vite+ runs that package's `vite-plus-base` bin, which applies the Bingo template in setup mode. Re-apply it with `vp run bingo`. The bin also accepts `--mode transition`, which a future `vp create --transition` can pass.

Select a known plugin when you create the repository. Vite+ 1.7 forwards arguments after `--` to the bin. On a terminal, omitting the flag opens a multiselect.

```bash
vp create @jaykingson:monorepo -- --plugins cdk-toolbox --directory aws-ops
```

`cdk-toolbox` is wired into `apps/cdk-app` and `apps/cdk-account-setup`. The plugin list lives in `@jaykingson/vite-plus-base`, not in the create manifest. See [docs/agents/create.md](docs/agents/create.md).

## Consumer wiring

Link from a sibling checkout (example: `tanstack-aws`):

```json
"@jaykingson/vite-plus-base": "link:../../vite-plus-base/packages/vite-plus-base"
```

Then run `vp run bingo` so the root picks up this package's `tsrs` pin, and type-check with `vp check`. See [docs/agents/typescript.md](docs/agents/typescript.md).

Then in `vite.config.ts`:

```ts
import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({});
```

See [packages/vite-plus-base/README.md](packages/vite-plus-base/README.md) for app and library presets.
