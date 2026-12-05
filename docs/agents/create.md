# vp create

`vp create @jaykingson` opens the organization picker. `vp create @jaykingson:monorepo` scaffolds a repository. Both read `createConfig.templates` from `@jaykingson/create`. The `monorepo` entry's `template` is the npm package `@jaykingson/vite-plus-base`.

Vite+ 1.7.0 (the release this repo runs) treats that npm specifier as a replaced template name. It does not rewrite it to `@jaykingson/create-vite-plus-base`. It does not detect Bingo on an npm specifier, so it does not pass `--mode`, `--skip-requests`, or `VP_CREATE_INTERACTIVE`. It confirms the package exists, then runs it with the workspace package manager's dlx (`pnpm dlx @jaykingson/vite-plus-base` on a pnpm project). The package's `vite-plus-base` bin is the one that runs. Setup is the default. `--mode transition` is accepted by the bin for a later `vp create --transition`.

`monorepo: true` hides the entry inside an existing monorepo and rejects `vp create @jaykingson:monorepo` there. Vite+ copies that flag onto the scaffold path only for a bundled relative template. An npm specifier stays a remote bin run. Vite+ injects `create.defaultTemplate` only for a bundled monorepo template, so this template writes `create.defaultTemplate: "@jaykingson"` into a new `vite.config.ts` itself.

The bin calls `runBingo`, the same composed preset as `vp run bingo`: the default blocks, plus `bingo.plugins` and `bingo.exclude` from `vite.config.ts`, then `.vite-plus-base/manifest.json`. Setup passes mode `setup`. Transition passes mode `transition` and does not call Bingo's CLI, so a matching `repository` field cannot take the fork path. A new repository with no `vite.config.ts` also gets `test.passWithNoTests` so `vp test` exits 0 before any tests exist.

Local `create.templates` entries whose `dependencies` include `bingo` are a different path: `node <bin> --skip-requests` and `VP_CREATE_INTERACTIVE`. That path is not what `vp create @jaykingson:monorepo` uses.

Until Vite+ passes `--mode transition` through to an npm template, re-apply the template with:

```bash
vp run bingo
```

`vp run bingo` runs `vite-plus-base-bingo`, which calls the same transition function as the bin's `--mode transition`.
