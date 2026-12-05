# Bingo blocks

Toolbox bingo blocks are an explicit `bingo.plugins` list. The design, the recommended API, and the open questions are in `docs/design/bingo-blocks-plugin.md`.

Author a block with `base` and `blockPackageJson` from `@jaykingson/vite-plus-base/bingo`, export a preset, and list it on `bingo.plugins`. `vp run bingo` loads that list. Do not scan dependencies and do not add a `vitePlusBase.blocks` marker.

`vp create @jaykingson:monorepo -- --plugins <id>` can add a plugin from the known list while scaffolding. The list is part of `@jaykingson/vite-plus-base`. Re-apply still reads `bingo.plugins` from the vite config. See `docs/agents/create.md`.
