# @jaykingson/create-vite-plus-base

npm `create-*` package for the `@jaykingson/vite-plus-base` Bingo template.

`vp create @jaykingson/vite-plus-base` installs this package and runs its compiled `bin`. The template source stays in `@jaykingson/vite-plus-base`. This package depends on that exact version (`workspace:*`, published as the base version this build was made with) and on the same `bingo` catalog entry.

```bash
vp create @jaykingson/vite-plus-base
```

The bin defaults to setup mode. `--mode transition` re-applies the composed preset with `runBingo`, the same runner as `vp run bingo`, and writes `.vite-plus-base/manifest.json`.
