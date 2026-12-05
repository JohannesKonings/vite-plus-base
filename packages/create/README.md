# @jaykingson/create

Manifest for `vp create @jaykingson`. Vite+ reads `createConfig.templates` from this package and does not run a bin.

```bash
vp create @jaykingson
vp create @jaykingson:monorepo
```

`monorepo` runs `@jaykingson/vite-plus-base`. That package's `vite-plus-base` bin applies the Bingo template in setup mode. Re-apply it in an existing repository with `vp run bingo`.

Plugin choice is not a field of this manifest. The base template owns the known list (label, package, preset export, scope) and reads `--plugins` itself:

```bash
vp create @jaykingson:monorepo -- --plugins cdk-toolbox --directory aws-ops
```

Further toolbox templates (for example a webapp toolbox) would be additional entries in `createConfig.templates`. They are not published yet. `cdk-toolbox` is a plugin of the monorepo template, not a separate create entry.
