# Changesets

Public packages in this repository are versioned with [Changesets](https://github.com/changesets/changesets).

Add a changeset in every pull request that changes a public package:

```bash
vp exec changeset
```

A change that should not publish a package still needs an empty changeset when that package's files changed:

```bash
vp exec changeset add --empty
```

`vp run bingo` writes this config when the workspace registry has a public package. Apps and packages with `public: false` are listed in `ignore`. Pushing to `main` opens or updates a pull request titled Version Packages. Merging that pull request publishes with npm trusted publishing and creates GitHub releases.

See `docs/agents/changesets.md`.
