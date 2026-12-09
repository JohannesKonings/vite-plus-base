# vp create

`vp create @jaykingson` opens the organization picker. `vp create @jaykingson:monorepo` scaffolds a repository. Both read `createConfig.templates` from `@jaykingson/create`. The `monorepo` entry's `template` is the npm package `@jaykingson/vite-plus-base`.

Vite+ 1.7.0 (the release this repo runs) treats that npm specifier as a replaced template name. It does not rewrite it to `@jaykingson/create-vite-plus-base`. It does not detect Bingo on an npm specifier, so it does not pass `--mode`, `--skip-requests`, or `VP_CREATE_INTERACTIVE`. It confirms the package exists, then runs it with the workspace package manager's dlx (`pnpm dlx @jaykingson/vite-plus-base` on a pnpm project). The package's `vite-plus-base` bin is the one that runs. Setup is the default. `--mode transition` is accepted by the bin for a later `vp create --transition`.

`monorepo: true` hides the entry inside an existing monorepo and rejects `vp create @jaykingson:monorepo` there. Vite+ copies that flag onto the scaffold path only for a bundled relative template. An npm specifier stays a remote bin run. Vite+ injects `create.defaultTemplate` only for a bundled monorepo template, so this template writes `create.defaultTemplate: "@jaykingson"` into a new `vite.config.ts` itself.

The bin calls `runBingo`, the same composed preset as `vp run bingo`: the default blocks, plus `bingo.plugins` and `bingo.exclude` from `vite.config.ts`, then `.vite-plus-base/manifest.json`. Setup passes mode `setup`. Transition passes mode `transition` and does not call Bingo's CLI, so a matching `repository` field cannot take the fork path. A new repository with no `vite.config.ts` gets a starter `defineWorkspaceConfig` (`create.defaultTemplate: "@jaykingson"` and `test.passWithNoTests`, so `vp test` exits 0 before any tests exist) and a devDependency on this package. That config registers the `bingo`, `check-packages`, and `devtools` tasks, which root `check-all` calls.

pnpm's built-in `minimumReleaseAge` is 1440 minutes and is non-strict. `pnpm dlx @jaykingson/vite-plus-base` with no version installs the newest release older than that cutoff, not the npm `latest` tag. Releases through `0.0.14` publish only `vite-plus-base-bingo` and `vite-plus-base-template`. pnpm then exits `ERR_PNPM_DLX_MULTIPLE_BINS` because no bin is named `vite-plus-base`. `0.0.15` and later publish that bin, and dlx selects it when several bins exist. An exact version (`@jaykingson/vite-plus-base@0.0.16`) is not held back by the non-strict default. `PNPM_CONFIG_MINIMUM_RELEASE_AGE=0` also forces the registry `latest`. The create end-to-end job uses that variable for packages it has just published. See `docs/agents/create-e2e.md`.

## Plugins at setup

A plugin package default-exports `definePlugin(...)` from `<package>/vite-plus-base` and peers `@jaykingson/vite-plus-base`. `--plugins` takes those package names. The base resolves and loads them. It does not keep a list of plugins.

`@jaykingson/create` `createConfig.plugins` is the multiselect catalog: `{ name, description }` next to `templates`. That manifest is the only place this repository names a real plugin package. The base package, its tests, and its docs do not. When the catalog is empty, or the manifest cannot be resolved, a terminal asks for comma-separated package names.

On a terminal, setup with no plugin flag opens that multiselect or the free-text prompt. `--plugins @example/example-plugin` (repeatable, or comma-separated) selects without a prompt. `--no-plugins` selects none. A non-terminal run with no flag selects none. A package that does not export the subpath fails before its directories are written.

Create-time options use `--<plugin-id>.<option> <value>` or `--<plugin-id>.<option>=<value>`. `id` is the plugin's slug, not the package name. Example: `--example-plugin.owner ada`. A missing flag on a terminal prompts with the option message. Otherwise the default is used, or setup fails and names the flag.

Setup writes the base files, installs each selected package, and creates every directory in `directories` (default `[id]`):

| Directory                           | Config                                          |
| ----------------------------------- | ----------------------------------------------- |
| `.`                                 | root `vite.config.ts` (`defineWorkspaceConfig`) |
| `packages/...`                      | `defineLibraryConfig`                           |
| anything else, including `apps/...` | `defineApplicationConfig`                       |

The root config is switched to `defineWorkspaceConfig` so `vp run bingo` exists. `create.defaultTemplate` stays `@jaykingson`. When the root already uses a `catalog:` specifier, or `pnpm-workspace.yaml` already has a `catalog:` map, the new dependency is `catalog:` and the installed version is pinned in that catalog. Otherwise that version is written directly. An existing specifier is left in place. The generated config default-imports `<package>/vite-plus-base` and lists `preset` on `bingo.plugins`, passing the resolved options when `preset` is a function. Setup then runs `vp install` and `runBingo` again so the plugin blocks apply.

`vp run bingo` and `--mode transition` do not prompt and do not read `--plugins`. They load `bingo.plugins` from the configs already on disk. The pnpm `minimumReleaseAgeExclude` list keeps the entries already in `pnpm-workspace.yaml`, including the ones `vp install` adds, and adds this package plus every configured plugin package. Names are deduped. Entries already present stay in their order, and names that were missing are appended. A second setup with the same selection writes the same files.

## Checks

The scaffold writes root `scripts.test` as `vp test`. Root `scripts["check-all"]` is `vp check --continue-on-error && vp run check-packages && vp test`, and `&& vp run -r check-all` is added only when bingo sees a non-root package `scripts["check-all"]`. The names are in `docs/agents/checks.md`.

`vp check` is the built-in format, lint, and type check. `test` is Vitest, and `expect()` assertions belong there. `check-<thing>` is one deterministic CLI check in the package that owns it (`check-migrations`, `check-synth`, `check-deps`). A plugin block may add `check-*` tasks to a package it owns. That package's `check-all` runs those tasks. Detection reads package.json scripts only. The next `vp run bingo` adds or drops the recursive step. `verify` is reserved for driving the running app.

The generated CI workflow and the pre-commit hook run `vp run check-all`. The hook also runs `vp staged`. Root tasks from `defineWorkspaceConfig` are `bingo`, `check-packages`, and `devtools`, so `test` and `check-all` do not share a name with a task.

## Arguments Vite+ forwards

Checked in Vite+ 1.7.0 (`v1.7.0`). `vp create @jaykingson:monorepo` resolves the `@jaykingson/create` manifest to the npm package `@jaykingson/vite-plus-base`. Vite+ does not rewrite that specifier to `@jaykingson/create-vite-plus-base`, and it does not treat it as a Bingo template, so it does not add `--skip-requests` or `VP_CREATE_INTERACTIVE`.

Arguments after `--` are the template's. Vite+ runs `pnpm dlx @jaykingson/vite-plus-base` plus those arguments (the workspace package manager's dlx). `--plugins` is not a `vp create` flag, so it has to come after `--`. `vp create --directory` is rejected for an npm template; pass `--directory` to the bin instead.

```bash
vp create @jaykingson:monorepo -- --plugins @example/example-plugin --example-plugin.owner ada --directory ops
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
