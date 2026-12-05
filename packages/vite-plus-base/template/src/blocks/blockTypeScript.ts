import { z } from "zod";

import { base } from "../base.ts";
import { getPackageDependencies, getPackageDependency } from "../data/packageData.ts";
import { blockPackageJson } from "./blockPackageJson/blockPackageJson.ts";
import { intakeFileAsJson } from "./intake/intakeFileAsJson.ts";
import { typescriptAgentDoc } from "./typescriptDoc.ts";

const TSRS_PACKAGE = "tsrs";
const TYPESCRIPT_PACKAGE = "typescript";

function dependencyRecord(packageData: Record<string, unknown> | undefined, field: string) {
  const value = packageData?.[field];
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }

  return value as Record<string, string>;
}

function catalogNameFromSpecifier(specifier: string | undefined) {
  if (!specifier?.startsWith("catalog:")) {
    return undefined;
  }

  const name = specifier.slice("catalog:".length);
  return name.length > 0 ? name : "default";
}

function hasTypescriptDependency(packageData: Record<string, unknown> | undefined) {
  return ["dependencies", "devDependencies", "optionalDependencies"].some((field) => {
    const dependencies = dependencyRecord(packageData, field);
    return dependencies?.[TYPESCRIPT_PACKAGE] !== undefined;
  });
}

function typescriptPackageJsonAddon(packageData: Record<string, unknown> | undefined) {
  const existingDevDependencies = dependencyRecord(packageData, "devDependencies");
  const versions = getPackageDependencies(TSRS_PACKAGE, "@types/node");
  const tsrsSpecifier = existingDevDependencies?.[TSRS_PACKAGE];
  const catalog = catalogNameFromSpecifier(tsrsSpecifier);
  const replacingHandPin = tsrsSpecifier !== undefined && catalog === undefined;

  return blockPackageJson({
    properties: {
      existingPackage: packageData,
      devDependencies: {
        [TSRS_PACKAGE]: catalog && tsrsSpecifier ? tsrsSpecifier : versions[TSRS_PACKAGE],
        "@types/node": existingDevDependencies?.["@types/node"] ?? versions["@types/node"],
      },
      removeDependencies: [TYPESCRIPT_PACKAGE, ...(replacingHandPin ? [TSRS_PACKAGE] : [])],
      catalogPins: [
        {
          catalog: catalog ?? "default",
          create: catalog !== undefined,
          name: TSRS_PACKAGE,
          version: versions[TSRS_PACKAGE],
        },
      ],
    },
  });
}

function resolvePackageData(
  props: { packageData?: Record<string, unknown> },
  options: { packageData?: Record<string, unknown> },
) {
  return props.packageData ?? options.packageData;
}

function blockTypeScriptCreation({
  props,
  options,
}: {
  props: { packageData?: Record<string, unknown> };
  options: { packageData?: Record<string, unknown> };
}) {
  const packageData = resolvePackageData(props, options);
  const version = getPackageDependency(TSRS_PACKAGE);
  const catalog = catalogNameFromSpecifier(
    dependencyRecord(packageData, "devDependencies")?.[TSRS_PACKAGE],
  );
  const destination = catalog ? "the pnpm catalog" : "devDependencies";

  return {
    extensions: [typescriptPackageJsonAddon(packageData)],
    files: {
      docs: {
        agents: {
          "typescript.md": typescriptAgentDoc,
        },
      },
    },
    suggestions: [
      `tsrs@${version} was written to ${destination}.`,
      "@types/node was added to devDependencies when it was missing.",
      ...(hasTypescriptDependency(packageData)
        ? ["Removed the direct typescript dependency. Type-check with vp check."]
        : []),
    ],
  };
}

export const blockTypeScript = base.createBlock({
  about: {
    name: "TypeScript",
  },
  props: {
    packageData: z.record(z.string(), z.unknown()).optional(),
  },
  intake({ files }) {
    const packageData = intakeFileAsJson(files, ["package.json"]);
    if (!packageData) {
      return undefined;
    }

    return { packageData };
  },
  produce(context) {
    return blockTypeScriptCreation(context);
  },
  transition(context) {
    return blockTypeScriptCreation(context);
  },
});
