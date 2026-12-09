import { createRequire } from "node:module";

import { z } from "zod";

import { base } from "../base.ts";
import { blockPackageJson } from "./blockPackageJson/blockPackageJson.ts";
import { intakeFile } from "./intake/intakeFile.ts";
import { intakeFileAsJson } from "./intake/intakeFileAsJson.ts";

const require = createRequire(import.meta.url);

/** Version of this package, pinned on a new repository so the starter config can import it. */
export const scaffoldBasePackageVersion = (
  require("@jaykingson/vite-plus-base/package.json") as { version: string }
).version;

/**
 * Registers `bingo`, `check-packages`, and `devtools`, and lets `vp test`
 * exit 0 before the repository has test files.
 * `bingo.blockPackageJson.name` is required by `defineWorkspaceConfig`.
 * An existing vite.config.ts is left to the repository.
 */
export function scaffoldViteConfigSourceFor(packageName: string): string {
  return `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: { name: ${JSON.stringify(packageName)} },
  },
  create: {
    defaultTemplate: "@jaykingson",
  },
  test: {
    passWithNoTests: true,
  },
});
`;
}

/** Starter written when the repository name is `app`. Plugin wiring treats this exact text as untouched. */
export const scaffoldViteConfigSource = scaffoldViteConfigSourceFor("app");

function starterPackageName(
  packageData: Record<string, unknown> | undefined,
  options: { name?: unknown; packageData?: { name?: unknown } },
): string {
  if (typeof packageData?.name === "string" && packageData.name.length > 0) {
    return packageData.name;
  }

  const optionsPackageName = options.packageData?.name;
  if (typeof optionsPackageName === "string" && optionsPackageName.length > 0) {
    return optionsPackageName;
  }

  if (typeof options.name === "string" && options.name.length > 0) {
    return options.name;
  }

  return "app";
}

function starterViteConfig(
  packageData: Record<string, unknown> | undefined,
  options: { name?: unknown; packageData?: { name?: unknown } },
) {
  return {
    files: {
      "vite.config.ts": scaffoldViteConfigSourceFor(starterPackageName(packageData, options)),
    },
    extensions: [
      blockPackageJson({
        properties: {
          existingPackage: packageData,
          devDependencies: {
            "@jaykingson/vite-plus-base": scaffoldBasePackageVersion,
          },
        },
      }),
    ],
  };
}

export const blockScaffoldViteConfig = base.createBlock({
  about: {
    name: "Scaffold Vite config",
  },
  props: {
    existingViteConfig: z.string().optional(),
    packageData: z.record(z.string(), z.unknown()).optional(),
  },
  intake({ files }) {
    return {
      existingViteConfig: intakeFile(files, ["vite.config.ts"])?.[0],
      packageData: intakeFileAsJson(files, ["package.json"]),
    };
  },
  produce({ props, options }) {
    if (props.existingViteConfig !== undefined) {
      return {};
    }

    return starterViteConfig(props.packageData, options);
  },
  transition({ props, options }) {
    if (props.existingViteConfig !== undefined) {
      return {};
    }

    return starterViteConfig(props.packageData, options);
  },
});
