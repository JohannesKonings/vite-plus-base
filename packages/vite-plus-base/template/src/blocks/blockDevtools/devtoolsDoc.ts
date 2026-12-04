export const devtoolsAgentDoc = `# Vite DevTools

The workspace root hosts [Vite DevTools](https://devtools.vite.dev/guide/) on the dev server. The [Vite Task](https://devtools.vite.dev/vite-task/) panel reads the \`vp run\` task graph (\`vp run --dry-run\`): cache status, inputs, outputs, changes, and dependencies. With the dev server running, Run executes the selected task in a DevTools terminal.

## Open it

\`\`\`bash
vp run devtools
\`\`\`

That task runs \`vp dev . --open /__devtools/\` and is not cached. The full-page UI is served at \`/__devtools/\`.

The dev server prints a 6-digit code and a magic link. Put that link's \`#devframe_otp=\` hash on \`/__devtools/\` (the printed link points at \`/\`, which 404s when the root has no \`index.html\`). After that, the Vite Task dock lists workspace tasks.

DevTools is enabled only for the dev server (\`devtools.apply: "serve"\`), so \`vp build\` is unchanged. \`embeddedVisibility: "passive"\` keeps an embedded dock hidden until Shift+Alt+D (⇧⌥D on macOS) if a page is served.

In a package workspace, plain \`vp dev\` still targets an app package. The \`devtools\` task passes \`.\` so Vite starts at the workspace root. That server does not need an \`index.html\`; the root URL can 404 while \`/__devtools/\` serves the UI.

The root \`vite.config.ts\` must call \`defineWorkspaceConfig\`. An existing \`devtools\` option or \`run.tasks.devtools\` entry is left in place.
`;
