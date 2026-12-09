export const checksAgentDoc = `# Checks

\`vp check\` is the built-in format, lint, and type check. \`--continue-on-error\` runs every enabled check instead of stopping at the first failure. The command still exits non-zero when any check fails. It works with \`--fix\`.

Before finishing, run \`vp check --fix --continue-on-error\` to fix what it can and list every remaining error, then \`vp run check-all\`.

\`test\` is Vitest. The root script is \`vp test\`. One Vitest run covers the packages. Assertions that use \`expect()\` belong in Vitest.

\`check-packages\` is the registry check. It is a root task, \`vp run check-packages\`, and it runs inside root \`check-all\`. It fails when a workspace package is not declared, a declared entry has no folder, a package sits outside \`apps/\` or \`packages/\`, an app is under \`packages/\` or a library is under \`apps/\`, or \`package.json\` \`private\` disagrees with the registry. \`vp run bingo\` syncs \`private\` from the registry.

\`check-<thing>\` is one deterministic CLI check, and it lives in the package that owns that thing. \`check-migrations\`, \`check-synth\`, and \`check-deps\` are examples. A plugin block may add \`check-*\` tasks to a package it owns.

A package \`check-all\` runs that package's \`check-*\` tasks.

The root \`check-all\` is written on every \`vp run bingo\`, in setup and in transition. Bingo reads each non-root workspace \`package.json\`. Vite+ \`run.tasks\` are not read. When none of those packages define \`scripts["check-all"]\`, the root script is:

\`\`\`bash
vp check --continue-on-error && vp run check-packages && vp test
\`\`\`

When at least one does, the root script is:

\`\`\`bash
vp check --continue-on-error && vp run check-packages && vp test && vp run -r check-all
\`\`\`

Vite+ prunes the root from that recursive run, so the root script does not call itself. The recursive step is omitted until a package defines \`check-all\`, because an empty recursive run fails with \`Task "check-all" not found\`. Adding or removing the last package \`check-all\` is picked up the next time \`vp run bingo\` runs.

CI, the release workflow, and the pre-commit hook run \`vp run check-all\`. The pre-commit hook also runs \`vp staged\`. Root \`check-all\` does not pass \`--fix\`.

\`verify\` is reserved for driving the running app.

![Check semantics](../design/check-semantics.png)

Source: \`docs/design/check-semantics.architecture.json\`. The same drawing is \`docs/design/check-semantics.svg\`.
`;
