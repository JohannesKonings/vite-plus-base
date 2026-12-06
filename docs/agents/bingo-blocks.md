# Bingo blocks

Toolbox bingo blocks are an explicit `bingo.plugins` list. The design, the recommended API, and the open questions are in `docs/design/bingo-blocks-plugin.md`.

Author a block with `base` and `blockPackageJson` from `@jaykingson/vite-plus-base/bingo`, export a preset, and list it on `bingo.plugins`. `vp run bingo` loads that list. Do not scan dependencies and do not add a `vitePlusBase.blocks` marker.

`vp create @jaykingson:monorepo -- --plugins <package>` loads that package's `<package>/vite-plus-base` export. There is no known-plugin list in the base. Re-apply still reads `bingo.plugins` from the vite config. See `docs/agents/create.md` and `docs/design/bingo-blocks-plugin.md`.
