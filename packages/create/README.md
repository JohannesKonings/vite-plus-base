# @jaykingson/create

Manifest for `vp create @jaykingson`. Vite+ reads `createConfig.templates` from this package and does not run a bin.

```bash
vp create @jaykingson
vp create @jaykingson:monorepo
```

`monorepo` runs `@jaykingson/vite-plus-base`. That package's `vite-plus-base` bin applies the Bingo template in setup mode. Re-apply it in an existing repository with `vp run bingo`.

Further toolbox templates (for example a CDK toolbox or a webapp toolbox) are additional entries in `createConfig.templates`. They are not published yet.
