import { base, blockPackageJson } from "../../../template/src/bingo.ts";

export const blockZetaTool = base.createBlock({
  about: { name: "Zeta Tool" },
  produce() {
    return {
      extensions: [
        blockPackageJson({
          properties: {
            devDependencies: {
              "zeta-tool": "^1.0.0",
            },
            enforcedDevDependencies: ["zeta-tool"],
          },
        }),
      ],
    };
  },
});

export const blocks = [blockZetaTool];
