import { z } from "zod";

import { base } from "../base.ts";
import { intakeFile } from "./intake/intakeFile.ts";

/**
 * Lets `vp test` exit 0 before the repository has test files.
 * An existing vite.config.ts is left to the repository.
 */
export const scaffoldViteConfigSource = `export default {
  create: {
    defaultTemplate: "@jaykingson",
  },
  test: {
    passWithNoTests: true,
  },
};
`;

export const blockScaffoldViteConfig = base.createBlock({
  about: {
    name: "Scaffold Vite config",
  },
  props: {
    existingViteConfig: z.string().optional(),
  },
  intake({ files }) {
    return { existingViteConfig: intakeFile(files, ["vite.config.ts"])?.[0] };
  },
  produce({ props }) {
    if (props.existingViteConfig !== undefined) {
      return {};
    }

    return {
      files: {
        "vite.config.ts": scaffoldViteConfigSource,
      },
    };
  },
  transition({ props }) {
    if (props.existingViteConfig !== undefined) {
      return {};
    }

    return {
      files: {
        "vite.config.ts": scaffoldViteConfigSource,
      },
    };
  },
});
