import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

import {
  createSystemContext,
  prepareOptions,
  runTemplate,
  runTemplateCLI,
  type Template,
} from "bingo";

import { intakeForTransition } from "./src/blocks/intake/intakeForTransition.ts";
import templateSource from "./src/template.ts";

const template = templateSource as unknown as Template;

type Mode = "setup" | "transition";

export interface TemplateInvocation {
  directory: string;
  help: boolean;
  mode: Mode;
  offline: boolean;
  preset?: string;
  skipFiles: boolean;
  skipRequests: boolean;
  skipScripts: boolean;
}

export function readInvocation(args = process.argv.slice(2)): TemplateInvocation {
  const help = args.includes("--help") || args.includes("--version");
  const { values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      directory: { type: "string" },
      mode: { type: "string" },
      offline: { type: "boolean" },
      preset: { type: "string" },
      "skip-files": { type: "boolean" },
      "skip-requests": { type: "boolean" },
      "skip-scripts": { type: "boolean" },
    },
    strict: false,
  });

  return {
    directory: typeof values.directory === "string" ? values.directory : ".",
    help,
    mode: readMode(values.mode),
    offline: booleanOption(values.offline, true),
    preset: typeof values.preset === "string" ? values.preset : undefined,
    skipFiles: booleanOption(values["skip-files"], false),
    skipRequests: booleanOption(values["skip-requests"], true),
    skipScripts: booleanOption(values["skip-scripts"], false),
  };
}

function booleanOption(value: boolean | string | undefined, fallback: boolean): boolean {
  if (value === undefined) {
    return fallback;
  }

  if (value === true || value === "true") {
    return true;
  }

  if (value === false || value === "false") {
    return false;
  }

  return fallback;
}

function readMode(mode: boolean | string | undefined): Mode {
  if (mode === undefined) {
    return "setup";
  }

  if (mode === "setup" || mode === "transition") {
    return mode;
  }

  throw new Error(`Invalid --mode "${String(mode)}". Use setup or transition.`);
}

function isInteractive() {
  if (process.env.VP_CREATE_INTERACTIVE === "0") {
    return false;
  }

  if (process.env.VP_CREATE_INTERACTIVE === "1") {
    return true;
  }

  return Boolean(process.stdin.isTTY);
}

function reportError(error: unknown) {
  console.error(error instanceof Error ? error.message : String(error));
  return 1;
}

/**
 * Re-apply the template the way `vp run bingo` does: Bingo `runTemplate` in
 * transition mode, reading the same intake, without Bingo's CLI fork path.
 */
export async function runVitePlusBaseTransition(): Promise<number> {
  try {
    return await applyTemplate({
      directory: ".",
      help: false,
      mode: "transition",
      offline: true,
      skipFiles: false,
      skipRequests: true,
      skipScripts: false,
    });
  } catch (error) {
    return reportError(error);
  }
}

/**
 * Bin entry for `vp create` and `vite-plus-base-template`.
 * Setup is the default. `--mode transition` uses {@link runVitePlusBaseTransition}'s runner.
 */
export async function runVitePlusBaseTemplate(args = process.argv.slice(2)): Promise<number> {
  try {
    const invocation = readInvocation(args);

    if (invocation.help || (invocation.mode === "setup" && isInteractive())) {
      if (!process.argv.some((arg) => arg === "--mode" || arg.startsWith("--mode="))) {
        process.argv.push("--mode", "setup");
      }

      return await runTemplateCLI(template);
    }

    return await applyTemplate(invocation);
  } catch (error) {
    return reportError(error);
  }
}

async function applyTemplate(invocation: TemplateInvocation): Promise<number> {
  const { directory } = invocation;
  const files = await intakeForTransition(directory);
  const system = createSystemContext({ directory, offline: invocation.offline });
  const prepared = await prepareOptions(template, {
    ...system,
    directory,
    existing: {
      directory,
      ...(invocation.preset ? { preset: invocation.preset } : {}),
    },
    files,
    offline: invocation.offline,
  });
  const options = {
    ...prepared,
    preset:
      typeof prepared.preset === "string" && prepared.preset.length > 0
        ? prepared.preset
        : (invocation.preset ?? "default"),
  };

  if (invocation.mode === "transition") {
    const require = createRequire(import.meta.url);
    const templatePackageData = JSON.parse(
      await readFile(require.resolve("@jaykingson/vite-plus-base/package.json"), "utf8"),
    ) as { name: string; version: string };

    console.log(
      `Running ${templatePackageData.name}@${templatePackageData.version} in transition mode`,
    );
  }

  const creation = await runTemplate(template, {
    ...system,
    directory,
    files,
    mode: invocation.mode,
    offline: invocation.offline,
    options,
    skips: {
      requests: invocation.skipRequests,
      ...(invocation.skipFiles ? { files: true } : {}),
      ...(invocation.skipScripts ? { scripts: true } : {}),
    },
  });

  for (const suggestion of creation.suggestions ?? []) {
    console.log(suggestion);
  }

  return 0;
}
