# @jaykingson/create

Manifest for `vp create @jaykingson`. Vite+ reads `createConfig.templates` from this package and does not run a bin.

```bash
vp create @jaykingson
vp create @jaykingson:monorepo
```

`monorepo` runs `@jaykingson/vite-plus-base`. That package's `vite-plus-base` bin applies the Bingo template in setup mode. Re-apply it in an existing repository with `vp run bingo`.

`createConfig.plugins` is the setup multiselect, and the only place this repository names real plugin packages. Each entry is a package name and a description. The base loads `<package>/vite-plus-base` for whichever names are selected. It does not keep its own list. An empty `plugins` array makes setup ask for package names.

```json
{
  "name": "@jaykingson/cdk-toolbox",
  "description": "CDK toolbox"
}
```

```bash
vp create @jaykingson:monorepo -- --plugins @jaykingson/cdk-toolbox --directory ops
```

Further toolbox templates (a separate `vp create` entry, not a plugin of `monorepo`) would be additional `createConfig.templates` entries. None are published yet.
