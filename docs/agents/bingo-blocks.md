# Bingo blocks

`vp run bingo` runs the vite-plus-base Stratum preset, then appends toolbox blocks it detects. A toolbox repo publishes those blocks in a package (conventional name `bingo-blocks`, one folder per block). A consumer depends on that package. There is no config list of blocks.

## Mark the package

```json
{
  "name": "bingo-blocks",
  "type": "module",
  "exports": {
    ".": "./dist/index.js"
  },
  "vitePlusBase": {
    "blocks": "."
  },
  "peerDependencies": {
    "@jaykingson/vite-plus-base": ">=0.0.12"
  }
}
```

`vitePlusBase.blocks` is a subpath of that package's `exports` (`"."` or `"./..."`). Detection uses this marker. The package name is not a signal. The module's named export `blocks` is an array of Stratum blocks. Take `@jaykingson/vite-plus-base` as a peer dependency so `base` and `blockPackageJson` are the same objects the runner uses.

## Author a block

Blocks are Stratum blocks. A dependency-only block declares devDependencies and does not patch source files.

```ts
import { base, blockPackageJson } from "@jaykingson/vite-plus-base/bingo";

export const blockCdkPreflight = base.createBlock({
  about: { name: "CDK Preflight" },
  produce() {
    return {
      extensions: [
        blockPackageJson({
          properties: {
            devDependencies: {
              "cdk-preflight": "^1.0.0",
            },
          },
        }),
      ],
    };
  },
});

export const blocks = [blockCdkPreflight];
```

`about.name` is slugged into the manifest owner (`CDK Preflight` becomes `cdk-preflight`). Pass `enforcedDevDependencies: ["cdk-preflight"]` only when the block's range must replace the specifier the repository already has.

## Detection

The transition runner is offline and reads the curated intake, including the root `package.json`, each workspace package's `package.json`, and `.vite-plus-base/manifest.json`. It collects `dependencies` and `devDependencies` names from those manifests, resolves each installed package's `package.json` from `node_modules`, and imports the marked subpath. A package that is not installed is skipped. A marked package that fails to load throws an error that names the package and the specifier. Packages load in sorted name order. Blocks keep the order of the `blocks` array. They are appended to the default preset.

## Dependency versions

A block declares that a dependency is used, with a range. When the consumer root `package.json` already lists that name in `dependencies` or `devDependencies`, the existing specifier stays, including `catalog:`. A missing name is added to `devDependencies` with the block's range. Two blocks that declare the same name must declare the same range. Stratum rejects the merge when they differ.

`vp run bingo` writes `.vite-plus-base/manifest.json`. Commit it. Version 1 is:

```json
{
  "version": 1,
  "dependencies": [
    {
      "name": "cdk-preflight",
      "range": "^1.0.0",
      "owner": "bingo-blocks:cdk-preflight",
      "status": "added"
    }
  ]
}
```

`range` is the range the block declared. `owner` is `base:<block-id>` or `<package>:<block-id>`. `status` is `added` (the specifier was missing and was written), `repo-owned` (an existing specifier was kept), or `enforced` (the block replaced it). Entries are sorted by name, then owner, then range. Later versions may add `files` and `tasks`. Readers ignore unknown keys.

The Vite+ Base DevTools dock reads this manifest. See `docs/agents/devtools.md`.
