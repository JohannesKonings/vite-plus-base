import { defineWorkspaceConfig } from "./packages/vite-plus-base/src/index.ts";

const archifySkillIgnores = [
  ".agents/skills/archify/**",
  ".agents/skills/archify-pr/**",
  "packages/vite-plus-base/template/src/blocks/blockArchify/vendored/**",
];

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: {
      name: "vite-plus-base",
    },
    blockAgentSkills: {
      glossaryMap: {
        root: {
          glossary: "GLOSSARY.md",
          adr: "docs/adr",
        },
        "packages/vite-plus-base": {
          glossary: "packages/vite-plus-base/GLOSSARY.md",
          adr: "packages/vite-plus-base/docs/adr",
        },
      },
    },
    blockArchify: {},
  },
  fmt: {
    ignorePatterns: archifySkillIgnores,
  },
  lint: {
    ignorePatterns: archifySkillIgnores,
  },
});
