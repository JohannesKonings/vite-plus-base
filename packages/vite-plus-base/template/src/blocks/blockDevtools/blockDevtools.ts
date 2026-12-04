import { z } from "zod";

import { base } from "../../base.ts";
import { blockPackageJson } from "../blockPackageJson/blockPackageJson.ts";
import { intakeFile } from "../intake/intakeFile.ts";
import { intakeFileAsJson } from "../intake/intakeFileAsJson.ts";
import { devtoolsAgentDoc } from "./devtoolsDoc.ts";
import {
  DEVTOOLS_PACKAGES,
  defaultWorkspaceViteConfig,
  patchWorkspaceViteConfig,
} from "./patchWorkspaceViteConfig.ts";

const OTHER_VITE_CONFIGS = [
  "vite.config.mts",
  "vite.config.js",
  "vite.config.mjs",
  "vite.config.cjs",
  "vite.config.cts",
];

function devtoolsPackageJsonAddon(packageData: Record<string, unknown> | undefined) {
  const existingDevDependencies = packageData?.devDependencies as
    | Record<string, string>
    | undefined;
  const devDependencies = Object.fromEntries(
    Object.entries(DEVTOOLS_PACKAGES).map(([name, version]) => [
      name,
      existingDevDependencies?.[name] ?? version,
    ]),
  );

  return blockPackageJson({
    properties: {
      existingPackage: packageData,
      devDependencies,
    },
  });
}

function blockDevtoolsCreation({
  props,
  options,
}: {
  props: { packageData?: Record<string, unknown>; viteConfig?: string; otherViteConfig?: boolean };
  options: { packageData?: Record<string, unknown> };
}) {
  const packageData = props.packageData ?? options.packageData;
  const suggestions = [
    "Vite DevTools was added. Run `vp run devtools` and use the Vite Task panel at /__devtools/.",
  ];
  let viteConfig: string | undefined;

  if (props.viteConfig) {
    const patched = patchWorkspaceViteConfig(props.viteConfig);
    if (patched.status === "patched") {
      viteConfig = patched.source;
    } else if (patched.status === "skipped") {
      suggestions.push(patched.reason);
    }
  } else if (props.otherViteConfig) {
    suggestions.push(
      'Found a root Vite config that is not vite.config.ts. Enable DevTools there with `devtools: { apply: "serve", embeddedVisibility: "passive" }` and a `devtools` task that runs `vp dev . --open /__devtools/`.',
    );
  } else {
    viteConfig = defaultWorkspaceViteConfig();
  }

  return {
    extensions: [devtoolsPackageJsonAddon(packageData)],
    files: {
      docs: {
        agents: {
          "devtools.md": devtoolsAgentDoc,
        },
      },
      ...(viteConfig ? { "vite.config.ts": viteConfig } : {}),
    },
    suggestions,
  };
}

export const blockDevtools = base.createBlock({
  about: {
    name: "Vite DevTools",
  },
  props: {
    packageData: z.record(z.string(), z.unknown()).optional(),
    viteConfig: z.string().optional(),
    otherViteConfig: z.boolean().optional(),
  },
  intake({ files }) {
    const packageData = intakeFileAsJson(files, ["package.json"]);
    const viteConfig = intakeFile(files, ["vite.config.ts"])?.[0];
    const otherViteConfig = OTHER_VITE_CONFIGS.some((filename) => intakeFile(files, [filename]));

    if (!packageData && !viteConfig && !otherViteConfig) {
      return undefined;
    }

    return {
      ...(packageData ? { packageData } : {}),
      ...(viteConfig ? { viteConfig } : {}),
      ...(otherViteConfig ? { otherViteConfig: true } : {}),
    };
  },
  produce(context) {
    return blockDevtoolsCreation(context);
  },
  transition(context) {
    return blockDevtoolsCreation(context);
  },
});
