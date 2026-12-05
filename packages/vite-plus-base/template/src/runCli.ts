import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import {
  createSystemContext,
  prepareOptions,
  runTemplate,
  runTemplateCLI,
  type Template,
} from "bingo";

import { intakeForTransition } from "./blocks/intake/intakeForTransition.ts";
import { loadToolboxBlocks } from "./blocks/intake/loadToolboxBlocks.ts";
import { createVitePlusBaseTemplate } from "./template.ts";

export function directoryFromArgv(argv: readonly string[]): string {
  const index = argv.indexOf("--directory");
  const next = index === -1 ? undefined : argv[index + 1];
  if (next && !next.startsWith("-")) {
    return next;
  }

  const equals = argv.find((arg) => arg.startsWith("--directory="));
  if (equals) {
    return equals.slice("--directory=".length);
  }

  return ".";
}

async function createTemplateForDirectory(directory: string) {
  const files = await intakeForTransition(directory);
  const toolboxBlocks = await loadToolboxBlocks({ directory, files });
  return {
    files,
    template: createVitePlusBaseTemplate(toolboxBlocks),
    toolboxBlocks,
  };
}

export async function runBingoTransition(argv: readonly string[] = process.argv): Promise<void> {
  const directory = directoryFromArgv(argv);
  const require = createRequire(import.meta.url);
  const templatePackageData = JSON.parse(
    await readFile(require.resolve("@jaykingson/vite-plus-base/package.json"), "utf8"),
  ) as { name: string; version: string };

  console.log(
    `Running ${templatePackageData.name}@${templatePackageData.version} in transition mode`,
  );

  const { files, template, toolboxBlocks } = await createTemplateForDirectory(directory);
  const packageNames = [...new Set(toolboxBlocks.map((entry) => entry.packageName))];
  if (packageNames.length > 0) {
    console.log(`Loaded vite-plus-base blocks from ${packageNames.join(", ")}`);
  }

  const typedTemplate = template as unknown as Template;
  const system = createSystemContext({ directory, offline: true });
  const options = await prepareOptions(typedTemplate, {
    ...system,
    directory,
    files,
    offline: true,
    existing: { directory },
  });

  const creation = await runTemplate(typedTemplate, {
    ...system,
    directory,
    files,
    mode: "transition",
    offline: true,
    options,
    skips: { requests: true },
  });

  for (const suggestion of creation.suggestions ?? []) {
    console.log(suggestion);
  }
}

export async function runTemplateBin(argv: readonly string[] = process.argv): Promise<number> {
  const directory = directoryFromArgv(argv);
  const { template } = await createTemplateForDirectory(directory);
  return runTemplateCLI(template as unknown as Template);
}
