import { z } from "zod";

import { base } from "../../src/bingo.ts";

/**
 * A Package JSON block that is not the template's blockPackageJson.
 * Plugins import their own copy; package scope must still pass packageOnly to it.
 */
export const foreignPackageJson = base.createBlock({
  about: { name: "Package JSON" },
  props: {
    properties: z
      .object({
        packageOnly: z.boolean().optional(),
      })
      .optional(),
  },
  produce({ props }) {
    if (props.properties?.packageOnly) {
      return {
        files: {
          "package.json": `${JSON.stringify(
            {
              name: "web",
              private: true,
              devDependencies: { "cdk-preflight": "^1.20.19" },
            },
            null,
            2,
          )}\n`,
        },
      };
    }

    return {
      files: {
        "pnpm-workspace.yaml": "packages:\n  - oops/*\n",
      },
    };
  },
});

export function foreignPlugin() {
  return base.createPreset({
    about: { name: "foreign-plugin" },
    blocks: [foreignPackageJson],
  });
}
