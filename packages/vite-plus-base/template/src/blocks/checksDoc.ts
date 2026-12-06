export const checksAgentDoc = `# Checks

\`vp check\` is the built-in format, lint, and type check.

\`test\` is Vitest. The root script is \`vp test\`. Assertions that use \`expect()\` belong in Vitest.

\`check-<thing>\` is one deterministic CLI check, and it lives in the package that owns that thing. \`check-migrations\`, \`check-synth\`, and \`check-deps\` are examples. A plugin block may add \`check-*\` tasks to a package it owns.

A package \`check-all\` runs that package's \`check-*\` tasks.

The root \`check-all\` runs everything:

\`\`\`bash
vp check && vp run -r test && vp run -r check-all
\`\`\`

Vite+ prunes the root package from that recursive \`check-all\`, so the root script does not call itself. When no other package defines \`check-all\`, that recursive run fails with \`Task "check-all" not found\`. The scaffold lists \`.vite-plus-base/workspace-checks\` in \`pnpm-workspace.yaml\`. That package's \`check-all\` exits 0 until a real package defines its own. CI and the pre-commit hook run \`vp run check-all\`. The pre-commit hook also runs \`vp staged\`.

\`verify\` is reserved for driving the running app.
`;
