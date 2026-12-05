# vp create

`vp create @jaykingson/vite-plus-base` is the scaffold command. Vite+ rewrites `@jaykingson/vite-plus-base` to the npm package `@jaykingson/create-vite-plus-base`, confirms that package exists on the npm registry, and runs its bin.

The template blocks live in `@jaykingson/vite-plus-base`. The create package is a compiled bin that calls the same runner. Its dependency on `@jaykingson/vite-plus-base` is `workspace:*`, so the published create package depends on the exact base version it was built with. `bingo` stays on the shared catalog entry. A peer dependency would not be installed when `vp create` installs and runs that bin on its own.

The bin defaults to setup mode. Setup and `--mode transition` both call `runBingo`, the same composed preset as `vp run bingo`: the default blocks, plus `bingo.plugins` and `bingo.exclude` from `vite.config.ts`, then `.vite-plus-base/manifest.json`. Setup passes mode `setup`. Transition passes mode `transition` and does not call Bingo's CLI, so a matching `repository` field cannot take the fork path (delete the tree, amend HEAD, force-push). Setup writes `vite.config.ts` only when that file is absent, with `test.passWithNoTests` so `vp test` exits 0 before the repository has tests.

Released Vite+ does not detect Bingo for an npm create package, and it does not pass `--mode`. It only appends `--skip-requests` and sets `VP_CREATE_INTERACTIVE` for a local generator registered in `create.templates`. `vp create <template> --transition` is the open Vite+ change [voidzero-dev/vite-plus#3704](https://github.com/voidzero-dev/vite-plus/pull/3704). When that ships, `vp create @jaykingson/vite-plus-base --transition` can replace `vp run bingo`, because the bin already accepts `--mode transition`.

Until that release, re-apply the template with:

```bash
vp run bingo
```
