# vp create

`vp create @jaykingson` opens the organization picker. `vp create @jaykingson:monorepo` scaffolds a repository. Both read `createConfig.templates` from `@jaykingson/create`. The `monorepo` entry's `template` is the npm package `@jaykingson/vite-plus-base`.

Vite+ 1.7.0 (the release this repo runs) treats that npm specifier as a replaced template name. It does not rewrite it to `@jaykingson/create-vite-plus-base`. It does not detect Bingo on an npm specifier, so it does not pass `--mode`, `--skip-requests`, or `VP_CREATE_INTERACTIVE`. It confirms the package exists, then runs it with the workspace package manager's dlx (`pnpm dlx @jaykingson/vite-plus-base` on a pnpm project). The package's `vite-plus-base` bin is the one that runs. Setup is the default. `--mode transition` is accepted by the bin for a later `vp create --transition`.

`monorepo: true` hides the entry inside an existing monorepo and rejects `vp create @jaykingson:monorepo` there. Vite+ copies that flag onto the scaffold path only for a bundled relative template. An npm specifier stays a remote bin run. Vite+ injects `create.defaultTemplate` only for a bundled monorepo template, so this template writes `create.defaultTemplate: "@jaykingson"` into a new `vite.config.ts` itself.

The bin calls `runBingo`, the same composed preset as `vp run bingo`: the default blocks, plus `bingo.plugins` and `bingo.exclude` from `vite.config.ts`, then `.vite-plus-base/manifest.json`. Setup passes mode `setup`. Transition passes mode `transition` and does not call Bingo's CLI, so a matching `repository` field cannot take the fork path. A new repository with no `vite.config.ts` also gets `test.passWithNoTests` so `vp test` exits 0 before any tests exist.

pnpm's built-in `minimumReleaseAge` is 1440 minutes and is non-strict. `pnpm dlx @jaykingson/vite-plus-base` with no version installs the newest release older than that cutoff, not the npm `latest` tag. Releases through `0.0.14` publish only `vite-plus-base-bingo` and `vite-plus-base-template`. pnpm then exits `ERR_PNPM_DLX_MULTIPLE_BINS` because no bin is named `vite-plus-base`. `0.0.15` and later publish that bin, and dlx selects it when several bins exist. An exact version (`@jaykingson/vite-plus-base@0.0.16`) is not held back by the non-strict default. `PNPM_CONFIG_MINIMUM_RELEASE_AGE=0` also forces the registry `latest`. The create end-to-end job uses that variable for packages it has just published. See `docs/agents/create-e2e.md`.

## Plugins at setup

The known plugin list lives in `@jaykingson/vite-plus-base` (`template/src/plugins/create-plugins.ts`). Each entry has a label, an npm package, a preset export, and a scope: `workspace`, `library`, or `application`. `@jaykingson/create` stays a template manifest. Vite+ does not read plugin metadata from it, and `vp run bingo` does not load it.

The first entry is `cdk-toolbox`: `@jaykingson/cdk-toolbox`, preset `cdkToolbox` from `@jaykingson/cdk-toolbox/bingo-blocks`, scope `application`, range `0.0.2`. The published `0.0.1` tarball points that export at `./dist/bingo-blocks.mjs` and does not include `dist`, so setup cannot import the preset.

On a terminal, setup with no plugin flag opens a multiselect. `--plugins cdk-toolbox` (repeatable, or comma-separated) selects without a prompt. `--no-plugins` selects none. A non-terminal run with no flag selects none. Unknown ids fail before any files are written.

Setup writes the base files, adds each selected package as a devDependency, and wires `bingo.plugins` on the config for that scope:

| Scope         | Config                                                 |
| ------------- | ------------------------------------------------------ |
| `workspace`   | root `vite.config.ts` (`defineWorkspaceConfig`)        |
| `application` | `apps/<id>/vite.config.ts` (`defineApplicationConfig`) |
| `library`     | `packages/<id>/vite.config.ts` (`defineLibraryConfig`) |

The root config is switched to `defineWorkspaceConfig` so `vp run bingo` exists. `create.defaultTemplate` stays `@jaykingson`. When the root already uses a `catalog:` specifier, or `pnpm-workspace.yaml` already has a `catalog:` map, the new dependency is `catalog:` and the version is pinned in that catalog. Otherwise the entry's range is written directly. An existing specifier is left in place. Setup then runs `vp install` and `runBingo` again so the plugin blocks apply. That second run can import the preset.

`vp run bingo` and `--mode transition` do not prompt and do not read `--plugins`. They load `bingo.plugins` from the configs already on disk. A second setup with the same selection writes the same files.

`cdk-toolbox` does not scaffold a CDK app. Its block adds `cdk-preflight`. A repository created with that plugin still needs `cdk.json`, a stack entry, `aws-cdk`, `aws-cdk-lib`, `constructs`, and a synth task before `cdk synth` can run.

## Arguments Vite+ forwards

Checked in Vite+ 1.7.0 (`v1.7.0`). `vp create @jaykingson:monorepo` resolves the `@jaykingson/create` manifest to the npm package `@jaykingson/vite-plus-base`. Vite+ does not rewrite that specifier to `@jaykingson/create-vite-plus-base`, and it does not treat it as a Bingo template, so it does not add `--skip-requests` or `VP_CREATE_INTERACTIVE`.

Arguments after `--` are the template's. Vite+ runs `pnpm dlx @jaykingson/vite-plus-base` plus those arguments (the workspace package manager's dlx). `--plugins` is not a `vp create` flag, so it has to come after `--`. `vp create --directory` is rejected for an npm template; pass `--directory` to the bin instead.

```bash
vp create @jaykingson:monorepo -- --plugins cdk-toolbox --directory aws-ops
```

`pnpm dlx` is spawned with stdin, stdout, and stderr inherited, so a real terminal still looks like a terminal inside the bin and the multiselect runs. Without a terminal, pass `--plugins`.

```bash
vp create @jaykingson:monorepo -- --directory aws-ops
```

Local `create.templates` entries whose `dependencies` include `bingo` are a different path: `node <bin> --skip-requests` and `VP_CREATE_INTERACTIVE`. That path is not what `vp create @jaykingson:monorepo` uses.

Until Vite+ passes `--mode transition` through to an npm template, re-apply the template with:

```bash
vp run bingo
```

`vp run bingo` runs `vite-plus-base-bingo`, which calls the same transition function as the bin's `--mode transition`.
