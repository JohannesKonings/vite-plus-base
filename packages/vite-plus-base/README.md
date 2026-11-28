# @jaykingson/vite-plus-base

Opinionated [vite-plus](https://viteplus.dev) defaults for monorepo roots, apps, and libraries.

## Install

```bash
pnpm add -D @jaykingson/vite-plus-base vite-plus
```

## Template (Bingo Stratum)

This package ships a [Bingo Stratum](https://www.create.bingo/engines/stratum/concepts/blocks) template that adds `dependency-cruiser` to `devDependencies`, installs [Matt Pocock's agent skills](https://github.com/mattpocock/skills) under `.agents/skills/`, and applies GitHub engineering setup docs in `docs/agents/`. Use it directly until [vite-plus transition mode](https://viteplus.dev/guide/create) is available.

**First-time setup**:

```bash
pnpm exec vite-plus-base-template --mode setup --directory .
```

**Update after upgrading** `@jaykingson/vite-plus-base`:

```bash
pnpm update @jaykingson/vite-plus-base
vp run bingo
```

`defineWorkspaceConfig` registers a `bingo` task that runs `vite-plus-base-bingo` (transition mode) and then `vp check --fix`.

Without a local install:

```bash
pnpm --package=@jaykingson/vite-plus-base dlx vite-plus-base-template --mode setup --directory .
pnpm --package=@jaykingson/vite-plus-base dlx vite-plus-base-bingo && vp check --fix
```

The template merges `dependency-cruiser` into `package.json`, installs Matt Pocock skills under `.agents/skills/`, writes GitHub issue-tracker setup to `docs/agents/`, patches `AGENTS.md`, and runs `vp install`. Re-run transition after upgrading to pick up version range changes and refresh the vendored skills snapshot.

When vite-plus supports Bingo transition mode, the same template will work via `vp create` without changing the template itself.

### Agent skills

Skills from [mattpocock/skills](https://github.com/mattpocock/skills) are vendored into the template and emitted under `.agents/skills/<skill-name>/`. Transition mode also removes the legacy `.cursor/skills/` directory.

GitHub engineering setup is applied automatically (no interactive prompts):

- `docs/agents/issue-tracker.md` — GitHub Issues via `gh`
- `docs/agents/triage-labels.md` — canonical triage labels
- `docs/agents/domain.md` — domain doc consumer rules

### Archify (opt-in)

[`blockArchify`](template/src/blocks/blockArchify/blockArchify.ts) is a normal preset block. It reads `bingo.blockArchify` itself, the same way the other blocks read their own `bingo` keys. With that object present, generate time downloads the [Archify v3.3.2 release](https://github.com/tt-a1i/archify/releases/tag/v3.3.2), checks `ARCHIFY_SOURCE.releaseSha256`, and writes the manifest paths under `.agents/skills/archify/` and `.agents/skills/archify-pr/`. The release zip has the `archify` skill only; `archify-pr` is fetched from the pinned commit and checked with the hashes next to that constant. The verified zip is cached under `$XDG_CACHE_HOME/vite-plus-base/archify` (or `~/.cache/vite-plus-base/archify`). The package does not contain the skill bytes. Commit the generated skills in the consumer.

```ts
export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "my-monorepo" },
    blockArchify: {},
  },
});
```

```bash
vp run bingo
```

There is no official npm package yet. When one exists, delete this block and link the skills with [pnpm Agent Skills](https://pnpm.io/agent-skills): add that package as a direct devDependency, then record approval and the link directory in `pnpm-workspace.yaml`:

```yaml
permissions:
  archify:
    skills: [archify, archify-pr]
skills:
  dirs:
    - .agents/skills
```

That link needs pnpm >= 12.18, where approval stores `permissions.<package>.skills` and `skills.dirs`. The template still writes `devEngines.packageManager` `12.9.1` for new repositories. This change does not bump that pin. Consumers have to be on pnpm >= 12.18 before the devDependency link will install the skills.

The snapshot is third-party code, including generated runtimes. Ignore it from format and lint:

```ts
const archifySkillIgnores = [".agents/skills/archify/**", ".agents/skills/archify-pr/**"];

export default defineWorkspaceConfig({
  fmt: { ignorePatterns: archifySkillIgnores },
  lint: { ignorePatterns: archifySkillIgnores },
});
```

The pin lives in `ARCHIFY_SOURCE` (`template/src/blocks/blockArchify/archifySource.ts`): repository, tag, commit SHA, release URL, and release sha256. Each skill directory keeps Archify's Apache-2.0 `LICENSE` (and the notices the renderer reads at runtime).

### Glossary map

For monorepos, add a `glossaryMap` under `bingo.blockAgentSkills` in the root `vite.config.ts`. The template generates `GLOSSARY-MAP.md` from it on first setup; transition mode preserves an existing `GLOSSARY-MAP.md`, `docs/agents/*`, and custom `AGENTS.md` subsections.

```ts
export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: "my-monorepo" },
    blockAgentSkills: {
      glossaryMap: {
        root: { glossary: "GLOSSARY.md", adr: "docs/adr" },
        "packages/app": { glossary: "packages/app/GLOSSARY.md" },
      },
    },
  },
});
```

### Maintainer: sync skills

To refresh the vendored Matt Pocock skills snapshot after upstream changes:

```bash
vp run @jaykingson/vite-plus-base#sync-skills
```

This clones [mattpocock/skills](https://github.com/mattpocock/skills) at the pinned ref in `skills-lock.json` and updates `template/src/blocks/blockAgentSkills/vendored/`. Archify is not part of that snapshot. Bump `ARCHIFY_SOURCE` when the release pin changes.

## Usage

**Monorepo root** (`vite.config.ts`):

```ts
import { defineLintPreset, defineWorkspaceConfig, lintOverride } from "@jaykingson/vite-plus-base";

const reactLint = defineLintPreset({
  plugins: ["react"],
  rules: { "react/self-closing-comp": "error" },
});

export default defineWorkspaceConfig({
  lint: {
    overrides: [
      lintOverride(["apps/web/**", "packages/ui/**"], reactLint),
      lintOverride(["**/*.test.ts", "**/*.spec.ts"], {
        plugins: ["vitest"],
        rules: { "typescript/no-explicit-any": "off" },
      }),
    ],
  },
});
```

Globs are resolved from the root `vite.config.ts`, so use workspace paths such as `apps/web/**` and `packages/ui/**`. See the [vite-plus monorepo guide](https://viteplus.dev/guide/monorepo) for details.

**Library package**:

```ts
import { defineLibraryConfig } from "@jaykingson/vite-plus-base";

export default defineLibraryConfig({
  // Vite / pack / test config for this package
});
```

**App or custom package**:

```ts
import { defineConfig } from "@jaykingson/vite-plus-base";

export default defineConfig({
  // lighter shared defaults only
});
```

## Overriding defaults

| What you want to change            | How                                                                   |
| ---------------------------------- | --------------------------------------------------------------------- |
| Rules for one app or package       | `lint.overrides` via `lintOverride()` in the root config              |
| Formatting for one path            | `fmt.overrides` via `fmtOverride()` in the root config                |
| Shared lint preset without `files` | `defineLintPreset()` in a separate file, spread into `lintOverride()` |
| Global lint / fmt / run settings   | Pass a partial config to `defineWorkspaceConfig()`                    |
| One nested lint flag               | `lint: { options: { typeCheck: false } }` (deep-merged)               |
| Full control, no presets           | `defineVitePlusConfig()`                                              |

`lint.overrides` and `fmt.overrides` arrays are **appended** to any defaults. Other arrays (such as `lint.jsPlugins`) are replaced when you provide them.

For monorepos, prefer root `lint.overrides` / `fmt.overrides` over per-package `lint` or `fmt` blocks. `vp check` always uses the root lint and format settings.

## Composing presets

Split overrides into small modules and compose them in the root config:

```ts
// tooling/lint/react.ts
import { defineLintPreset } from "@jaykingson/vite-plus-base";

export const reactLint = defineLintPreset({
  plugins: ["react"],
  rules: { "react/self-closing-comp": "error" },
});
```

```ts
// vite.config.ts
import { defineWorkspaceConfig, lintOverride } from "@jaykingson/vite-plus-base";
import { reactLint } from "./tooling/lint/react";

export default defineWorkspaceConfig({
  lint: {
    overrides: [lintOverride(["apps/web/**"], reactLint)],
  },
});
```
