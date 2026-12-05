export const devtoolsAgentDoc = `# Vite DevTools

\`defineWorkspaceConfig\` enables [Vite DevTools](https://devtools.vite.dev/guide/) for the dev server. \`@vitejs/devtools\` and \`@vitejs/devtools-vite-task\` are dependencies of \`@jaykingson/vite-plus-base\`, and the preset imports them from that package. A version bump is enough. This block only writes this document.

The [Vite Task](https://devtools.vite.dev/vite-task/) panel reads the \`vp run\` task graph (\`vp run --dry-run\`): cache status, inputs, outputs, changes, and dependencies. With the dev server running, Run executes the selected task in a DevTools terminal.

## Open it

\`\`\`bash
vp run devtools
\`\`\`

That task runs \`vp dev . --open /__devtools/\` and is not cached. The full-page UI is served at \`/__devtools/\`.

The dev server prints a 6-digit code and a magic link. Put that link's \`#devframe_otp=\` hash on \`/__devtools/\` (the printed link points at \`/\`, which 404s when the root has no \`index.html\`). After that, the Vite Task dock lists workspace tasks.

The plugin applies only to \`serve\`, so \`vp build\` is unchanged. \`embeddedVisibility: "passive"\` keeps an embedded dock hidden until Shift+Alt+D (⇧⌥D on macOS) if a page is served.

In a package workspace, plain \`vp dev\` still targets an app package. The \`devtools\` task passes \`.\` so Vite starts at the workspace root. That server does not need an \`index.html\`; the root URL can 404 while \`/__devtools/\` serves the UI.

## Override

\`defineWorkspaceConfig\` deep-merges objects and replaces arrays. A \`plugins\` value replaces the default DevTools plugin, so \`plugins: []\` turns it off. \`run.tasks\` deep-merges: pass \`run.tasks.devtools\` to change that task's \`command\` or \`cache\`. Omitting the task, or setting it to \`undefined\`, leaves the default in place. Extra tasks stay beside \`bingo\` and \`devtools\`.
`;
