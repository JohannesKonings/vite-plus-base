import { base, blockPackageJson } from "../../src/bingo.ts";

export const blockRepoNote = base.createBlock({
  about: { name: "repo-note" },
  produce() {
    return {
      files: { "repo-note.txt": "first\n" },
      extensions: [
        blockPackageJson({
          properties: { devDependencies: { "repo-tool": "^1.0.0" } },
        }),
      ],
    };
  },
});

export const blockRepoNoteLater = base.createBlock({
  about: { name: "repo-note" },
  produce() {
    return {
      files: { "repo-note.txt": "later\n" },
      extensions: [
        blockPackageJson({
          properties: { devDependencies: { "repo-tool": "^1.0.0" } },
        }),
      ],
    };
  },
});

export function repoPlugin() {
  return base.createPreset({
    about: { name: "repo-plugin" },
    blocks: [blockRepoNote, blockRepoNoteLater],
  });
}
