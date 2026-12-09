# vite-plus-base

The bingo-stratum template that scaffolds a Vite+ repository.

## Language

**Node pin**:
The single exact Node.js version a repository develops with. Local tooling and CI both install this version.
_Avoid_: Engines range, runtime version

**Engines range**:
The Node.js versions a package claims its consumers can use.
_Avoid_: Node pin

**Package workspace**:
A repository that groups multiple packages under one package manager.
_Avoid_: Editor workspace, bingo workspace

**Minimum release age**:
The time that must pass after a dependency version is published before it may be adopted — by an updater proposing a bump or by the package manager resolving an install.
_Avoid_: Release cooldown, version maturation period

**Publish release**:
Publishing a public package from the Version Packages pull request that Changesets opens on push to `main`.
_Avoid_: Minimum release age, upstream release

**Plugin package**:
An npm package that default-exports a `VitePlusBasePlugin` from `<package>/vite-plus-base` and peers `@jaykingson/vite-plus-base`. Setup loads whatever package name it is given.
_Avoid_: Known plugin list, short plugin id

**Create catalog**:
The `createConfig.plugins` list on `@jaykingson/create`: package name and description for the setup multiselect. An empty list asks for package names instead.
_Avoid_: Hardcoded plugin ids

**tsrs pin**:
The exact `tsrs` build this package tests with. Bingo writes that build into a consumer's root devDependencies or pnpm catalog.
_Avoid_: typescript dependency, hand pin
