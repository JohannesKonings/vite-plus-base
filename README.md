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

| Path                             | Package                                                                                |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `packages/vite-plus-base`        | `@jaykingson/vite-plus-base` — opinionated vite-plus config API and the Bingo template |
| `packages/create-vite-plus-base` | `@jaykingson/create-vite-plus-base` — `vp create` bin for that template                |

## Create a repository

```bash
vp create @jaykingson/vite-plus-base
```

Vite+ maps that name to `@jaykingson/create-vite-plus-base` and runs its compiled bin. The bin applies the Bingo template in `@jaykingson/vite-plus-base` in setup mode. Re-apply the same template in an existing repository with `vp run bingo`. The bin also accepts `--mode transition`, which is what `vp create @jaykingson/vite-plus-base --transition` will pass once Vite+ releases that flag. See [docs/agents/create.md](docs/agents/create.md).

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
