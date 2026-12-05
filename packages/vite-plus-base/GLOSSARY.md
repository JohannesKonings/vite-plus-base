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

**Repo-owned specifier**:
The dependency version a repository already declares. Bingo keeps that specifier when a block declares the same dependency.
_Avoid_: Pinned version, enforced range

**Toolbox blocks package**:
A package that marks `vitePlusBase.blocks` and exports Stratum blocks for `vp run bingo` to run.
_Avoid_: Plugin list, bingo config

**Publish release**:
Publishing a package version from this repository to a registry (for example on push to `main`).
_Avoid_: Minimum release age, upstream release
