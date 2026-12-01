# Research: stricter Oxlint sources

Primary sources only. Fetched **2026-12-01**. Violation counts from running these sources on this repo are in [lint-strictness-evaluation.md](../lint-strictness-evaluation.md). That run loaded `@interfere/landmines@0.4.0` and the anti-slop plugin under the repo's oxlint 1.94.0.

| Source            | What it actually is                                                                                                                                                                                                                  | Pinned revision                                                                                                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare lint   | Shareable Oxlint **config** `@cloudflare/oxlint-config` **0.2.0**, built on `@nkzw/oxlint-config` **4.1.0**. `cloudflare/workers-sdk` consumes it.                                                                                   | [oxlint-config `4dd1bb82`](https://github.com/cloudflare/oxlint-config/commit/4dd1bb82e63eac925f31917f22d09a8650b26bd5) (main, 2026-11-23); [workers-sdk `dbcb8c28`](https://github.com/cloudflare/workers-sdk/commit/dbcb8c28d9e6d0aaff7f8a182086845aa88e11bd) (main, 2026-12-01) |
| landmine          | Oxlint JS plugin **`@interfere/landmines` 0.4.0**. There is no `eslint-plugin-landmine` or `oxlint-plugin-landmine`.                                                                                                                 | [interfere-inc/landmines `abe23a58`](https://github.com/interfere-inc/landmines/commit/abe23a5898f9823eebf57d63a323a5af8883e69b) (main, 2026-11-27); [npm](https://www.npmjs.com/package/@interfere/landmines)                                                                     |
| ant-slop          | Vendored Oxlint rules in **[dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop)**. Private package name `oxlint-plugin-anti-slop`. **No official npm release.** Upstream tells readers to prefer `@cloudflare/oxlint-config`. | [`63dbb09f`](https://github.com/dmmulroy/anti-slop/commit/63dbb09f73438e550a6991dc6d778f979ffbf183) (main, 2026-11-20)                                                                                                                                                             |
| Oxlint JS plugins | Official loader for ESLint v9-compatible plugins and Oxlint `definePlugin` plugins. Vite+ **1.7.0** (installed here) exposes the same field as `lint.jsPlugins` and bundles **oxlint 1.94.0**.                                       | [JS Plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins.html); [viteplus.dev/guide/lint](https://viteplus.dev/guide/lint); `node_modules/vite-plus/package.json`                                                                                                            |

## Summary

Cloudflare's public lint bar is a config preset, not a plugin you register under `jsPlugins`. It turns Oxlint's `correctness` category **off** and lists rules explicitly, almost all at **`error`**. Twelve of those rules are a JS plugin named `quality`, copied from anti-slop. `workers-sdk` extends that preset and then turns a large set of the new rules back off.

`@interfere/landmines` is a real Oxlint JS plugin (MIT, Interfere, Inc.) aimed at tests that pass while hiding failure. It is loaded with `jsPlugins`. It is not an ESLint plugin.

`dmmulroy/anti-slop` is the real anti-slop ruleset: an Oxlint JS plugin meant to be copied into the repo. Community npm packages exist; they are forks, and the ones checked here lag upstream. Six generic rules (plus five Effect rules) are **not** in `@nkzw/oxlint-config`'s `quality` plugin, so they are the part of anti-slop that Cloudflare's preset does not already turn on.

Oxlint loads both ESLint v9 plugins and Oxlint JS plugins through `jsPlugins`. Custom parsers and type-aware JS rules are unsupported. `vp lint` reads `lint` in `vite.config.ts`, typed as Oxlint's config. This repo's `vite-plus-base` preset **replaces** `lint.jsPlugins` when a consumer sets that array.

---

## 1. Cloudflare

Two different artifacts share this name. The shareable setup is [`@cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config). The largest public consumer is [`cloudflare/workers-sdk`](https://github.com/cloudflare/workers-sdk).

### `.oxlintrc.jsonc` is gone

On workers-sdk `main` at `dbcb8c28`, [`.oxlintrc.jsonc` returns 404](https://github.com/cloudflare/workers-sdk/blob/dbcb8c28d9e6d0aaff7f8a182086845aa88e11bd/.oxlintrc.jsonc). Lint config is [`oxlint.config.mts`](https://github.com/cloudflare/workers-sdk/blob/dbcb8c28d9e6d0aaff7f8a182086845aa88e11bd/oxlint.config.mts). [PR #17079](https://github.com/cloudflare/workers-sdk/pull/17079) (merged 2026-11-20, merge commit `0d7e3df21dbb72f12d289f5d790c5899176f5adf`) replaced the JSONC file, moved oxlint 1.56 → 1.94, and swapped `oxlint-tsgolint` for `tsrs`. Root `package.json` at that commit depends on:

| Package                     | Range               |
| --------------------------- | ------------------- |
| `@cloudflare/oxlint-config` | `^0.2.0`            |
| `oxlint`                    | `^1.94.0`           |
| `tsrs`                      | `^7.1.0-beta.tsrs3` |
| `eslint-plugin-turbo`       | `^2.8.17`           |

Source: [workers-sdk `package.json`](https://github.com/cloudflare/workers-sdk/blob/dbcb8c28d9e6d0aaff7f8a182086845aa88e11bd/package.json) at `dbcb8c28`.

### `@cloudflare/oxlint-config` 0.2.0

Apache-2.0. npm peers (all optional): `oxlint ^1.94.0`, `tsrs >=7.1.0-beta.tsrs2`, `vite-plus >=1.7.0`. Runtime dependency: `@nkzw/oxlint-config` **4.1.0**. Node `^22.18.0 || >=24`. The package exports the same `index.js` from `.` and `./vite-plus` ([package.json](https://github.com/cloudflare/oxlint-config/blob/4dd1bb82e63eac925f31917f22d09a8650b26bd5/package.json)).

[`index.js`](https://github.com/cloudflare/oxlint-config/blob/4dd1bb82e63eac925f31917f22d09a8650b26bd5/index.js) spreads `@nkzw/oxlint-config` and then:

- Drops nkzw's `no-console: off` overrides, so `no-console` stays an error, including entry points nkzw exempts.
- For `**/*.{ts,tsx,mts,cts}`: `no-throw-literal` off, `typescript/only-throw-error` error.
- For TS tests (`*.{test,spec,integration,e2e}.*` and `__tests__/`): off for `typescript/no-explicit-any`, `typescript/no-non-null-assertion`, `typescript/no-unsafe-argument`, `typescript/no-unsafe-assignment`, `typescript/no-unsafe-member-access`, `typescript/only-throw-error`, `typescript/unbound-method`.
- For JS: the five `typescript/no-unsafe-*` rules off.
- Extra rules, all `"error"`: `eqeqeq` (plain severity, so `null` is checked; nkzw had `null: "ignore"`), `import/no-self-import`, `no-eval`, `typescript/unbound-method`, `import/consistent-type-specifier-style` `["error", "prefer-top-level"]`, `typescript/consistent-type-imports`, `typescript/no-confusing-non-null-assertion`, `typescript/no-non-null-assertion`, `typescript/no-unnecessary-type-assertion`, `typescript/no-unsafe-argument`, `typescript/no-unsafe-assignment`, `typescript/no-unsafe-call`, `typescript/no-unsafe-member-access`, `typescript/no-unsafe-return`, `typescript/no-unsafe-type-assertion`, `typescript/switch-exhaustiveness-check` with `allowDefaultCaseForExhaustiveSwitch` and `considerDefaultExhaustiveForUnions`, `@typescript-eslint/no-misused-promises`, `no-promise-executor-return`, `typescript/no-floating-promises`, `typescript/use-unknown-in-catch-callback-variable`, `unicorn/prefer-set-has`.

It does **not** set `categories`, `plugins`, `jsPlugins`, `env`, or `options` itself. Those come from nkzw 4.1.0.

Documented usage ([README](https://github.com/cloudflare/oxlint-config/blob/4dd1bb82e63eac925f31917f22d09a8650b26bd5/README.md)): `extends: [cloudflare]` plus explicit `env` and `ignorePatterns`, because Oxlint 1.94 reads those from the root config. Vite+:

```ts
import cloudflare from "@cloudflare/oxlint-config/vite-plus";
import { defineConfig } from "vite-plus";

export default defineConfig({
  lint: {
    extends: [cloudflare],
    env: cloudflare.env,
    ignorePatterns: cloudflare.ignorePatterns,
  },
});
```

Enabled rules are errors. The README says category defaults are off so an Oxlint upgrade cannot enable rules through category membership. That matches the nkzw object below. Oxlint's own default is the opposite: with no config, the `correctness` category is on ([Configuration](https://oxc.rs/docs/guide/usage/linter/config.html)).

### Inherited base: `@nkzw/oxlint-config` 4.1.0

Fetched from [jsDelivr `@nkzw/oxlint-config@4.1.0/index.js`](https://cdn.jsdelivr.net/npm/@nkzw/oxlint-config@4.1.0/index.js), the version `package.json` pins. MIT, author Christoph Nakazawa. This is the file Cloudflare spreads.

```js
categories: { correctness: "off" },
env: { browser: true, builtin: true, es2024: true, node: true },
plugins: ["typescript", "import", "jsx-a11y", "oxc", "promise", "react", "unicorn", "vitest"],
jsPlugins: [
  { name: "@nkzw", specifier: import.meta.resolve("@nkzw/eslint-plugin") },
  { name: "quality", specifier: import.meta.resolve("./quality/index.js") },
  { name: "no-only-tests", specifier: import.meta.resolve("eslint-plugin-no-only-tests") },
],
options: { reportUnusedDisableDirectives: "error", typeAware: true },
```

Every rule in that file's `rules` object is severity `"error"`. The full name list is the `rules` object in the file above (eslint core, `import-x/*`, `jsx-a11y/alt-text`, `oxc/*`, `promise/*`, `react/*`, `unicorn/*`, `@typescript-eslint/*`, `@nkzw/no-instanceof`, `@nkzw/require-use-effect-arguments`, `no-only-tests/no-only-tests`). TS files turn a set of syntax rules off (`no-undef`, `no-redeclare`, and others) because the type checker covers them, and turn `prefer-rest-params` and `prefer-spread` on. Test files add `vitest/require-awaited-expect-poll`.

`quality` is a JS plugin. Its header says it is adapted from [dmmulroy/anti-slop `13909c9e`](https://github.com/dmmulroy/anti-slop/tree/13909c9e07590f5a85d93c62712259fe14a883f7) ([`quality/index.js`](https://cdn.jsdelivr.net/npm/@nkzw/oxlint-config@4.1.0/quality/index.js)). All twelve are `"error"`:

| Rule                                         | What the anti-slop README says it catches                           |
| -------------------------------------------- | ------------------------------------------------------------------- |
| `quality/no-array-filter-map`                | Adjacent eager `filter`/`map` on arrays                             |
| `quality/no-reduce-accumulator-copy`         | Copying the accumulator inside `reduce`                             |
| `quality/no-chained-type-assertions`         | Nested `as` / angle-bracket assertions                              |
| `quality/no-conditional-empty-object-spread` | `...(cond ? { x } : {})`                                            |
| `quality/no-known-value-widening`            | Known values assigned to `unknown`, `object`, or an open dictionary |
| `quality/no-object-parameters`               | `object` on function inputs                                         |
| `quality/no-reflect-apply`                   | Global `Reflect.apply`                                              |
| `quality/no-reflect-get`                     | Global `Reflect.get`                                                |
| `quality/no-unknown-returns`                 | Functions whose contract is `unknown` / `Promise<unknown>`          |
| `quality/no-unknown-type-aliases`            | Aliases that resolve to `unknown`                                   |
| `quality/no-unsafe-dictionary-type`          | Dictionary values of `unknown`, `any`, `object`, `{}`               |
| `quality/no-widen-then-assert`               | Widen a known value, then assert it back                            |

nkzw's README describes the same twelve rules and the `quality/` prefix ([nkzw-tech/oxlint-config README](https://github.com/nkzw-tech/oxlint-config/blob/main/README.md)). Peers: `oxlint >=1.94.0`, `tsrs >=0.25.0-ts7.1.0-beta || ^7.1.0-beta.tsrs2`, `vite-plus >=1.7.0`, optional `eslint-plugin-perfectionist` for the `/with-sorting` entry. Cloudflare's default export does not use `/with-sorting`.

### workers-sdk on top of the preset

[`oxlint.config.mts`](https://github.com/cloudflare/workers-sdk/blob/dbcb8c28d9e6d0aaff7f8a182086845aa88e11bd/oxlint.config.mts) spreads the preset (`...cloudflare`), then overrides. It does not use `extends`.

`options.reportUnusedDisableDirectives` is `"off"` until the disabled rules below are turned back on.

Project rules kept at `"error"` (beyond the preset): `curly: ["error", "all"]`, `typescript/consistent-type-imports` with `disallowTypeAnnotations: false`, `@typescript-eslint/no-namespace`, `no-shadow` allowing `expect`, `vitest/no-focused-tests`, `turbo/no-undeclared-env-vars`, three `workers-sdk/*` rules, `@typescript-eslint/no-deprecated`, a configured `no-unused-vars`, and `no-restricted-imports` for `ci-info`, `vitest`'s `expect`, and `am-i-vibing`. `no-console` is `"off"` at the top and `"error"` only in published packages (`cli`, `create-cloudflare`, `miniflare`, `wrangler`, `workers-utils`).

Because the preset sets `categories.correctness` to off, workers-sdk re-lists former category rules at `"error"`. The file's own comment names them: `import/default`, `import/namespace`, `no-caller`, `no-iterator`, `no-unassigned-vars`, `oxc/bad-array-method-on-arguments`, `oxc/erasing-op`, `oxc/only-used-in-recursion`, `react/forward-ref-uses-ref`, `react/no-did-mount-set-state`, `react/no-this-in-sfc`, `react/no-unsafe`, `react/no-will-update-set-state`, `typescript/no-implied-eval`, `typescript/no-this-alias`, `typescript/no-useless-empty-export`, five `unicorn/*` rules, and ten `vitest/*` rules. PR #17079 says `vitest/no-export` could not be kept: it is Jest-only in oxlint 1.94.

Rules left `"off"` from before the preset: `@typescript-eslint/await-thenable`, `no-base-to-string`, `no-duplicate-type-constituents`, `no-for-in-array`, `no-misused-spread`, `no-redundant-type-constituents`, `restrict-template-expressions`, `typescript/unbound-method`, `no-meaningless-void-operator`, `require-array-sort-compare`, `unicorn/no-new-array`, `unicorn/no-thenable`, `unicorn/no-useless-fallback-in-spread`, `unicorn/no-useless-spread`, `vitest/hoisted-apis-on-top`, `vitest/warn-todo`, `vitest/no-conditional-tests`.

`jsPlugins` is the preset's list plus:

```ts
jsPlugins: [
  ...cloudflare.jsPlugins,
  "eslint-plugin-turbo",
  { name: "workers-sdk", specifier: "./packages/lint-config-shared/oxlint-plugin.mjs" },
];
```

The local plugin ([`oxlint-plugin.mjs`](https://github.com/cloudflare/workers-sdk/blob/dbcb8c28d9e6d0aaff7f8a182086845aa88e11bd/packages/lint-config-shared/oxlint-plugin.mjs)) exports four ESLint-shaped rules. Descriptions are the `docs.description` strings in each rule file at `dbcb8c28`:

| Rule                                             | Severity in config                                     | Catches                                                                                    |
| ------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `workers-sdk/no-unsafe-command-execution`        | error (off in some test/script globs)                  | Template literals and string concatenation in `child_process` command execution            |
| `workers-sdk/no-direct-recursive-rm`             | error                                                  | `fs.rm` / `fs.rmSync` with `recursive`; wants `removeDir` from `@cloudflare/workers-utils` |
| `workers-sdk/require-description-when-disabling` | error                                                  | A disable comment without a description after `--`                                         |
| `workers-sdk/no-wrangler-named-imports`          | error, only under `packages/vite-plugin-cloudflare/**` | Named imports from `"wrangler"`                                                            |

A final `files: ["**/*"]` override turns preset rules off on existing code. The file says to re-enable them one commit at a time. That list is the practical gap between "what Cloudflare's preset enables" and "what workers-sdk currently enforces":

`@nkzw/no-instanceof`, `array-callback-return`, `eqeqeq`, `import/consistent-type-specifier-style`, `import/export`, `import/no-namespace`, `no-empty`, `no-promise-executor-return`, `no-useless-assignment`, `object-shorthand`, `oxc/approx-constant`, `oxc/no-accumulating-spread`, `prefer-arrow-callback`, `prefer-object-has-own`, `prefer-promise-reject-errors`, `preserve-caught-error`, all twelve `quality/*` rules, many `react/*` rules (`button-has-type`, `immutability`, `jsx-no-target-blank`, `no-unescaped-entities`, `no-unknown-property`, `preserve-manual-memoization`, `refs`, `rules-of-hooks`, `set-state-in-effect`, `static-components`, `use-memo`), `typescript/array-type`, `typescript/no-import-type-side-effects`, `typescript/no-misused-promises`, `typescript/no-unnecessary-type-assertion`, all `typescript/no-unsafe-*`, `typescript/only-throw-error`, `typescript/return-await`, `typescript/switch-exhaustiveness-check`, `typescript/use-unknown-in-catch-callback-variable`, and a long `unicorn/*` prefer-* set. Further per-file overrides turn off `typescript/no-deprecated` and several `vitest/*` rules where oxlint 1.94 / `tsrs` newly reported them.

TS tests re-enable `typescript/no-explicit-any` and `typescript/no-non-null-assertion`, which the preset relaxes. Miniflare still turns `no-explicit-any` off.

### Can Oxlint load it?

The preset is a config object (`extends` or a spread), not a `jsPlugins` entry. Using it **does** load three JS plugins: `@nkzw/eslint-plugin` (an ESLint plugin), `eslint-plugin-no-only-tests` (an ESLint plugin), and the local `quality` plugin. workers-sdk also loads `eslint-plugin-turbo` and its own plugin the same way. `quality` is AST/scope analysis, so it sits inside the JS-plugin limits in section 4. The preset's type-aware rules are native Oxlint rules with `options.typeAware: true`, which needs `tsrs`. Vite+ 1.7.0 already depends on `oxlint@1.94.0` and `tsrs@7.1.0-beta.tsrs2`.

---

## 2. landmine

The lint plugin is **[`@interfere/landmines`](https://www.npmjs.com/package/@interfere/landmines) 0.4.0** ([GitHub](https://github.com/interfere-inc/landmines), commit `abe23a58`). Author: Interfere, Inc. License: MIT. Description: "Oxlint rules that keep AI-written code honest: real implementations, real signals, no flake masking."

npm search for `landmine` on 2026-12-01 does not return `eslint-plugin-landmine` or `oxlint-plugin-landmine`. Two other packages match the word and are not this ruleset:

| Package                                                      | What it is                                                                       |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| [`landmine` 0.0.1](https://www.npmjs.com/package/landmine)   | "Proximity trigger", published 2014 by `geekjuice`. Unrelated.                   |
| [`landmines` 0.2.2](https://www.npmjs.com/package/landmines) | Agent-facing known-bug notes (`devanshranjan10/landmines`). Unrelated to Oxlint. |

### Kind of plugin

Oxlint JS plugin. [`packages/landmines/src/plugin.ts`](https://github.com/interfere-inc/landmines/blob/abe23a5898f9823eebf57d63a323a5af8883e69b/packages/landmines/src/plugin.ts) calls `definePlugin` from `@oxlint/plugins` with `meta.name: "landmines"`. Published entry is `./dist/plugin.mjs` ([package.json](https://github.com/interfere-inc/landmines/blob/abe23a5898f9823eebf57d63a323a5af8883e69b/packages/landmines/package.json)). Peer: `oxlint >=1.81.0`. Engines: Node `>=22.18.0`. Direct dependencies include `@oxlint/plugins@1.81.0` (exact), `@babel/parser`, `zod`, `jsonc-parser`, `oxc-resolver`. `eslint` is a devDependency only. There is no ESLint flat-config export.

Load it as the README shows:

```json
{
  "jsPlugins": [{ "name": "landmines", "specifier": "@interfere/landmines" }],
  "rules": { "landmines/no-test-doubles": "error" }
}
```

Or extend `./node_modules/@interfere/landmines/configs/recommended.json` (and the other category files). [`recommended.json` 0.4.0](https://cdn.jsdelivr.net/npm/@interfere/landmines@0.4.0/configs/recommended.json) registers the plugin and sets every correctness and suspicious rule to `"error"`.

| Config file   | Severity                          | Enables                                         |
| ------------- | --------------------------------- | ----------------------------------------------- |
| `recommended` | error                             | correctness + suspicious                        |
| `correctness` | error                             | wrong or failure-hiding code                    |
| `suspicious`  | error                             | code that passes today and flakes or lies later |
| `pedantic`    | warn                              | size and layout limits                          |
| `style`       | warn                              | formatting and idiom                            |
| `restriction` | error (`package-scripts` is warn) | comments, test placement, scripts, exports      |
| `all`         | mixed, as above                   | every rule                                      |

Rule text below is from the [README at `abe23a58`](https://github.com/interfere-inc/landmines/blob/abe23a5898f9823eebf57d63a323a5af8883e69b/README.md), shortened to one line. The `plugin.ts` rule map matches this list.

### Correctness (recommended)

| Rule                        | Catches                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| `no-conditional-expect`     | Assertions behind `if`, `&&`, `?:`, or `catch`, including inside hand-written fakes              |
| `no-silent-catch`           | `void p.catch(() => {})` and the same empty rejection handler                                    |
| `strict-msw`                | MSW started without `onUnhandledRequest: "error"` (msw 2) or `onUnhandledFrame: "error"` (msw 3) |
| `no-stale-render-assertion` | Reading a rendered hook value synchronously after polling other state                            |
| `no-project-max-workers`    | `maxWorkers` inside a named Vitest project                                                       |
| `no-self-container-query`   | Tailwind `@md:` (and similar) on the element that declares the container                         |

### Suspicious (recommended)

| Rule                         | Catches                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `no-test-doubles`            | Module mocks, `vi.fn(impl)`, stubbed globals, patched prototypes, fake responses. Observation-only spies are allowed |
| `no-fixed-sleep`             | Fixed real-time delays in tests, and Playwright `waitForTimeout` / `networkidle`                                     |
| `no-unsignaled-poll`         | `expect.poll` / `vi.waitFor` / `vi.waitUntil` on spies, and test loops that wait on `Date.now()`                     |
| `no-shared-signal`           | `AbortSignal.timeout` or one `AbortController` stored at module or `describe` scope in a test file                   |
| `no-flake-masking`           | Test retries and raised timeouts in Vitest, Jest, and Playwright                                                     |
| `no-parameter-branch`        | Branching on a `test.each` parameter inside the test body                                                            |
| `no-imported-mutation`       | Assigning to properties of an imported module object from test, fixture, or test-utils files                         |
| `no-elapsed-time-bound`      | Upper bounds on wall-clock elapsed time                                                                              |
| `no-cold-start-in-test`      | Spawning a process, browser, Miniflare, or Wrangler inside a test body                                               |
| `no-cold-import-in-test`     | A dynamic `import()` that only a test reaches                                                                        |
| `no-styling-class-assertion` | Asserting Tailwind color or visibility classes in `*.browser.test.tsx`                                               |
| `no-clipboard-read-text`     | `navigator.clipboard.readText()` in `*.browser.test.*`                                                               |

### Pedantic (warn)

| Rule                      | Catches                                                                                   |
| ------------------------- | ----------------------------------------------------------------------------------------- |
| `max-file-lines`          | Source files over 500 lines (`max` option)                                                |
| `max-exports-per-module`  | Modules with more than 6 exported names                                                   |
| `max-files-per-directory` | More than 20 source files directly in one directory                                       |
| `no-prefix-cluster`       | Sibling files that share a name prefix instead of a folder                                |
| `declared-test-inputs`    | A package test that reads files outside the package without declaring Turbo `test` inputs |

### Style (warn)

| Rule                         | Catches                                                                 |
| ---------------------------- | ----------------------------------------------------------------------- |
| `padding-between-statements` | Statements packed without blank lines outside compact groups. Autofixes |
| `no-inline-hex-encoding`     | Per-byte `toString(16).padStart(2, "0")` hex loops                      |
| `no-explicit-return-types`   | Explicit return types on implementations                                |

### Restriction

| Rule                             | Catches                                                                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `no-comments`                    | Prose comments. Directives, licence headers, `// WARNING:`, and TSDoc on public API are allowed                             |
| `colocated-tests`                | Tests that do not sit beside the implementation they import                                                                 |
| `test-file-names`                | `.spec.ts`, `.tests.ts`, `helpers.ts`, `mocks.ts`; wants `.test.ts`, `.fixture.ts`, `.test-utils.ts`                        |
| `test-dir-only-cross-functional` | Unit tests inside `test/` directories                                                                                       |
| `package-exports`                | Catch-all `package.json` exports such as `"./*": "./src/*.ts"`                                                              |
| `no-scripts-directory`           | Code under `scripts/`                                                                                                       |
| `no-github-scripts`              | `.ts`, `.sh`, and `.py` under `.github`                                                                                     |
| `package-scripts`                | Bespoke `package.json` script names, or scripts that run a TypeScript file with `bun` / `node`. Warn in the shipped configs |

Several rules take an `allow` map of path → current count and fail when the count grows **or** shrinks.

### Can Oxlint load it?

Yes. That is the supported install path. Rules are syntactic and scope-based, not type-aware, so they avoid the type-aware JS-plugin gap. The published package depends on `@oxlint/plugins@1.81.0` while Vite+ 1.7.0 bundles `@oxlint/plugins@1.94.0`. Vite+'s lint guide says a second pin can drift from the linter that loads the plugin ([guide](https://viteplus.dev/guide/lint), also `node_modules/vite-plus/docs/guide/lint.md`). `vp lint` on this repo loaded 0.4.0 under oxlint 1.94.0; counts are in the evaluation doc.

Rules worth evaluating for a Vite+ library, from `recommended` only: `no-conditional-expect`, `no-silent-catch`, `no-fixed-sleep`, `no-flake-masking`, `no-unsignaled-poll`, `no-shared-signal`, `no-imported-mutation`, `no-elapsed-time-bound`, `no-cold-import-in-test`. `no-test-doubles` bans mocks outright. `strict-msw`, `no-cold-start-in-test`, clipboard, styling, container-query, and the pedantic/restriction set are tied to MSW, Workers, Tailwind, Turbo, or repo policy.

---

## 3. ant-slop

The ruleset people mean is **[dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop)** at `63dbb09f`. Author: Dillon Mulroy. License: MIT ([LICENSE](https://github.com/dmmulroy/anti-slop/blob/63dbb09f73438e550a6991dc6d778f979ffbf183/LICENSE)). `package.json` name is `oxlint-plugin-anti-slop`, version `0.1.2`, **`"private": true`**. Dependency: `@oxlint/plugins@1.78.0` exact, with `oxlint@1.78.0` as a devDependency. The README states there is no official npm package and that the project is meant to be vendored. The same README, and the install skill, say to prefer [`cloudflare/oxlint-config`](https://github.com/cloudflare/oxlint-config) unless a rule that config does not cover is required.

### Kind of plugin

Oxlint JS plugin. Register the copied entry:

```ts
jsPlugins: [{ name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" }];
```

Effect rules are a second plugin, `./tools/oxlint/anti-slop/effect/index.ts`, name `anti-slop-effect`, and only for repos that use Effect. The same `jsPlugins` and `rules` go under `lint` in a Vite+ config. The README says the rules use Oxlint's ESTree and lexical scope, not a TypeScript type checker, and do not infer imported types or cross-file signatures.

### Generic rules

All enabled at `"error"` in the README's sample config, plus native `oxc/no-accumulating-spread`. Descriptions from the README:

| Rule                                        | Catches                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `no-array-filter-map`                       | Adjacent eager array `filter`/`map`; lazy iterator pipelines are allowed                                |
| `no-reduce-accumulator-copy`                | Non-spread accumulator copies inside reducers                                                           |
| `no-chained-type-assertions`                | Nested `as` and angle-bracket assertions; `as const`-only chains are allowed                            |
| `no-conditional-empty-object-spread`        | Object spreads with a conditional `{}` branch                                                           |
| `no-known-value-widening`                   | Known expressions flowing into `unknown`, `object`, an anonymous object, or an open dictionary          |
| `no-module-mocking`                         | Vitest/Jest `mock`, `doMock`, and `unstable_mockModule`                                                 |
| `no-object-parameters`                      | `object` (and aliases that resolve to it) on function inputs                                            |
| `no-reflect-apply`                          | Global `Reflect.apply`                                                                                  |
| `no-reflect-get`                            | Global `Reflect.get`                                                                                    |
| `no-runtime-typeof`                         | Ad hoc `typeof` narrowing; existence probes against `"undefined"` are allowed                           |
| `no-shape-in-symbol-names`                  | The substring `shape` in locally owned symbol names                                                     |
| `no-unknown-parameters`                     | `unknown` on function inputs, except `cause` and a type-predicate subject                               |
| `no-unknown-returns`                        | Function contracts that resolve to `unknown`, `Promise<unknown>`, or `PromiseLike<unknown>`             |
| `no-unknown-type-aliases`                   | Aliases whose resolved type is `unknown`                                                                |
| `no-unsafe-dictionary-type`                 | Dictionary value types of `unknown`, `any`, `object`, `{}`                                              |
| `no-widen-then-assert`                      | Widen known evidence, then assert it narrower                                                           |
| `require-readable-spacing`                  | Missing blank lines between declarations, around multiline bindings, and before control flow. Autofixes |
| `require-safety-comment-for-type-assertion` | A non-const assertion without a nearby `SAFETY:` (configurable markers) comment                         |

### Effect rules (separate plugin)

| Rule                             | Catches                                                            |
| -------------------------------- | ------------------------------------------------------------------ |
| `no-manual-effect-error-tag`     | `_tag` checks inside broad `Effect.catch` / `catchAll` / `catchIf` |
| `no-manual-tag-comparison`       | Direct `_tag` comparisons and switches                             |
| `no-manual-tagged-construction`  | Literal `{ _tag: "..." }` construction                             |
| `no-service-constructor-imports` | Named `make*` imports from relative modules outside tests          |
| `prefer-effect-match`            | Chained literal ternaries over the same value                      |

### Already inside Cloudflare's preset

`@nkzw/oxlint-config@4.1.0` `quality/*` copies twelve of the generic rules from anti-slop commit `13909c9e` (2026-10-13). These six generic rules are **not** in that plugin, so they are the ones still unique to anti-slop:

`no-module-mocking`, `no-runtime-typeof`, `no-shape-in-symbol-names`, `no-unknown-parameters`, `require-readable-spacing`, `require-safety-comment-for-type-assertion`.

The five Effect rules are also absent. workers-sdk currently sets every `quality/*` rule to `"off"` in a repo-wide override, so adopting the preset does not mean those twelve are enforced there today.

### Other packages that match the name

npm search for `anti-slop` returns hundreds of hits. These are the ones that are actually lint plugins, checked against their own package metadata and READMEs on 2026-12-01:

| Package                                                                                                        | Relation to dmmulroy/anti-slop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`antislop-plugin` 0.1.0](https://www.npmjs.com/package/antislop-plugin)                                       | Tony Edgal's community npm build. MIT. Not official. [UPSTREAM.md](https://cdn.jsdelivr.net/npm/antislop-plugin@0.1.0/docs/UPSTREAM.md) records upstream commit `c44ef22` (older than `63dbb09f` and older than the `13909c9e` snapshot nkzw copied). Only version published (2026-09-30). Exports `.` and `./effect` for Oxlint, `./config` (`antiSlopConfig`), and `./eslint` for ESLint. Peers optional: `oxlint *`, `@oxlint/plugins *`, `eslint >=9`. Node `>=22.18.0`. Oxlint load: `defineConfig(antiSlopConfig)` from `antislop-plugin/config`. |
| [`@aranlucas/oxlint-plugin-anti-slop` 0.1.1](https://www.npmjs.com/package/@aranlucas/oxlint-plugin-anti-slop) | Packaged fork. MIT. Upstream pin `13909c9e` (2026-10-13). Effect plugin dropped. Peer `oxlint >=1.78.0`. Depends on `@oxlint/plugins ^1.89.0`.                                                                                                                                                                                                                                                                                                                                                                                                          |
| [`oxlint-anti-slop` 0.5.0](https://www.npmjs.com/package/oxlint-anti-slop)                                     | Separate plugin by `emiliosp` ([README](https://cdn.jsdelivr.net/npm/oxlint-anti-slop@0.5.0/README.md)). MIT. Oxlint JS plugin, `jsPlugins` name `anti-slop`. Overlapping ideas, **different rule ids** (`no-typeof-outside-guards`, `no-unnecessary-type-widening`, `no-unsafe-dictionary-values`, `tests-require-given-when-then`, and others). Requires Node 26 and Oxlint 1.86.                                                                                                                                                                     |
| [`eslint-plugin-anti-slop` 0.5.0](https://www.npmjs.com/package/eslint-plugin-anti-slop)                       | Different product (jakyeamos). ESLint 9 flat-config rules for React/TS UI: placeholder copy, demo data, gradient text, `use client`. Not the Mulroy ruleset.                                                                                                                                                                                                                                                                                                                                                                                            |

`biome-anti-slop`, `auto-anti-slop`, and many `@scope/oxlint-config` packages describe themselves as ports or vendored copies. They were not treated as the source.

### Can Oxlint load it?

Yes, as a JS plugin, either vendored (upstream's instructions) or via a community package's specifier. The rules do not use TypeScript type information. `antislop-plugin` can also be loaded as an ESLint plugin through `antislop-plugin/eslint`; that path is for ESLint, not required for Oxlint. Upstream pins `@oxlint/plugins@1.78.0`. The same Vite+ drift warning as landmines applies if a published build imports a different `@oxlint/plugins` than Vite+ 1.7.0's 1.94.0.

---

## 4. Oxlint JS plugins and `vp lint`

### Official behavior

[JS Plugins](https://oxc.rs/docs/guide/usage/linter/js-plugins.html), fetched 2026-12-01, and the installed Oxlint **1.94.0** schema (`node_modules/.pnpm/oxlint@1.94.0_…/node_modules/oxlint/configuration_schema.json`) agree:

- JS plugins are **alpha** and not covered by semver.
- The API targets **ESLint v9+**. The docs say most existing ESLint plugins work, and that APIs removed in ESLint v9 or earlier will not be added.
- `jsPlugins` entries are import specifiers (`./plugin.js`, `eslint-plugin-foo`, `@foo/eslint-plugin`), resolved relative to the config file, or `{ name, specifier }` aliases.
- Rules are enabled separately under `rules` as `"plugin-name/rule-name"`.
- An alias is required when the plugin name is reserved for a native Rust plugin. The config page lists `react`, `unicorn`, `typescript`, `oxc`, `import`, `jest`, `vitest`, `jsx-a11y`, `nextjs`.

Supported, from that page: AST traversal and parent/ancestor walks, fixes, rule options, selectors, `SourceCode` text and token APIs, scope analysis, code paths, `// oxlint-disable`, and language-server suggestions.

Not supported yet, from that page:

- Custom file formats and parsers (Svelte, Vue, Angular).
- Rules that need TypeScript type information.

The 1.94 schema adds: TypeScript plugin files load on Node `>=22.18` (type stripping), Deno, and Bun. Older Node must use JavaScript plugins.

[Configuration](https://oxc.rs/docs/guide/usage/linter/config.html) shows the same `jsPlugins` shape inside `.oxlintrc.json` and `oxlint.config.ts`. `overrides[].jsPlugins` exists. `extends` merges config objects; package imports work from `oxlint.config.ts`, not from `.oxlintrc.json`.

Conformance plugins named on the JS Plugins page: `eslint-plugin-cypress`, `@e18e/eslint-plugin`, `eslint-plugin-mocha`, `eslint-plugin-playwright`, `eslint-plugin-react-hooks`, `eslint-plugin-regexp`, `eslint-plugin-sonarjs`, `eslint-plugin-storybook`, `@stylistic/eslint-plugin`, `eslint-plugin-testing-library`. The page says the list is not exhaustive.

### Vite+ 1.7.0

Installed in this repo: `vite-plus@1.7.0`. Its `package.json` depends on `oxlint@=1.94.0`, `@oxlint/plugins@=1.94.0`, and `tsrs@=7.1.0-beta.tsrs2`. `dist/define-config-*.d.ts` types `lint` as `OxlintConfig` from `oxlint`. `dist/lint.d.ts` is `export type * from "oxlint"`.

[viteplus.dev/guide/lint](https://viteplus.dev/guide/lint) (same text as `node_modules/vite-plus/docs/guide/lint.md`):

- Put config in the root `vite.config.ts` `lint` block. A separate `oxlint.config.ts` or `.oxlintrc.json` is discouraged.
- `vp lint`, `vp lint --fix`, `vp lint --type-aware`.
- `lint.jsPlugins` is the Oxlint `jsPlugins` field. Example: `jsPlugins: ['./lint/my-plugin.js']` and `rules: { 'my/no-foo': 'error' }`.
- Author plugins with `definePlugin` / `defineRule` from `vite-plus/lint/plugins`, and `RuleTester` from `vite-plus/lint/plugins-dev`. Both re-export the bundled Oxlint. The guide says not to add a direct `oxlint` or `@oxlint/plugins` dependency.
- `vp migrate` rewrites `@oxlint/plugins` to `vite-plus/lint/plugins` except when a package declares those dependencies for a published plugin ([migrate rules](https://viteplus.dev/guide/migrate-rules)).

`@cloudflare/oxlint-config`'s Vite+ snippet uses `lint.extends`, `lint.env`, and `lint.ignorePatterns`, which are the same Oxlint fields.

This repo's preset merger treats `lint.jsPlugins` as a **replaced** array, while `lint.overrides` is appended ([`packages/vite-plus-base/README.md`](https://github.com/JohannesKonings/vite-plus-base/blob/main/packages/vite-plus-base/README.md)). [`packages/vite-plus-base/src/presets.ts`](https://github.com/JohannesKonings/vite-plus-base/blob/main/packages/vite-plus-base/src/presets.ts) sets:

```ts
jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
rules: { "vite-plus/prefer-vite-plus-imports": "error" },
```

A consumer `lint.jsPlugins` array replaces that entry unless it includes `vite-plus/oxlint-plugin` again.

### What that means for the three sources

| Source                                | Loaded via `jsPlugins`?                                                                                                 | Notes                                                                                                         |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `@cloudflare/oxlint-config`           | The preset itself is `lint.extends` (or a spread). Its `quality`, `@nkzw`, and `no-only-tests` plugins are `jsPlugins`. | Needs Oxlint 1.94 and `tsrs` for the native type-aware rules. Vite+ 1.7.0 meets that.                         |
| `@interfere/landmines`                | Yes. `{ name: "landmines", specifier: "@interfere/landmines" }`.                                                        | Oxlint plugin, not an ESLint plugin. Peer oxlint `>=1.81.0`. Ships its own `@oxlint/plugins@1.81.0`.          |
| `dmmulroy/anti-slop`                  | Yes, after vendoring, specifier pointed at `index.ts`. Community builds use a package specifier.                        | Not type-aware. No official npm package. `antislop-plugin` also has an ESLint entry; Oxlint does not need it. |
| `oxlint-anti-slop` (emiliosp)         | Yes, but it is a different rule set.                                                                                    | Node 26 and Oxlint `>=1.86` per its README.                                                                   |
| `eslint-plugin-anti-slop` (jakyeamos) | Only if its ESLint 9 API stays inside the supported surface. It is a UI/product plugin, not Mulroy's rules.             | Not verified against Oxlint's conformance list.                                                               |

---

## Rules worth evaluating

For a Vite+ TypeScript library that already runs oxlint 1.94 through `vp lint`:

1. **`@cloudflare/oxlint-config` as a preset**, then keep or drop rules explicitly. The part that is stricter than a typical correctness-category config, and not Workers-specific, is the type-safety and promise set (`typescript/no-unsafe-*`, `no-non-null-assertion`, `no-floating-promises`, `no-misused-promises`, `switch-exhaustiveness-check`, `consistent-type-imports`) plus the twelve `quality/*` rules. workers-sdk shows those `quality/*` rules failing a large existing repo; they are on in the preset and off in that repo's trailing override.
2. **Anti-slop rules the preset does not include:** `no-module-mocking`, `no-runtime-typeof`, `no-unknown-parameters`, `require-safety-comment-for-type-assertion`. `no-shape-in-symbol-names` and `require-readable-spacing` are style policy. Effect rules only apply if the repo uses Effect.
3. **Landmines `recommended` test rules:** `no-conditional-expect`, `no-silent-catch`, `no-fixed-sleep`, `no-flake-masking`, `no-unsignaled-poll`, `no-elapsed-time-bound`, `no-cold-import-in-test`, `no-imported-mutation`. Treat `no-test-doubles` as a separate decision. Skip `restriction` / `pedantic` unless the repo wants that policy.
