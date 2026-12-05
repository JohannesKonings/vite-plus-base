import { base, blockPackageJson } from "../../../template/src/bingo.ts";

export const blockExamplePreflight = base.createBlock({
  about: { name: "Example Preflight" },
  produce() {
    return {
      extensions: [
        blockPackageJson({
          properties: {
            devDependencies: {
              "example-preflight": "^2.0.0",
              "kept-dep": "^9.9.9",
            },
          },
        }),
      ],
    };
  },
});

export const blocks = [blockExamplePreflight];
