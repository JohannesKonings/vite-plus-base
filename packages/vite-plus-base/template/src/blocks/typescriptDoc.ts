export const typescriptAgentDoc = `# TypeScript

\`vp check\` type-checks with [\`tsrs\`](https://github.com/oxc-project/tsrs) (oxc TypeScript). \`@jaykingson/vite-plus-base\` is the source of that version. The package peers the exact \`tsrs\` build it tests with, and keeps the same build in its own devDependencies. \`tsrs\` stays off the package's regular dependencies so the consumer root, not a nested \`node_modules\`, is where \`vp check\` and VS Code resolve it.

\`vp run bingo\` writes that pin into the root \`devDependencies\`. When the root already uses a \`catalog:\` specifier, bingo leaves the specifier in place and writes the pin into the pnpm catalog instead. A direct \`typescript\` dependency is removed. Run \`vp install\` afterward so \`./node_modules/tsrs/tsdk\` exists.

VS Code \`js/ts.tsdk.path\` is \`./node_modules/tsrs/tsdk\`.
`;
