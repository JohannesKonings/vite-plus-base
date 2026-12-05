import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { parseArgs } from "node:util";

import { runTemplateCLI, type Template } from "bingo";

import { runBingo } from "./src/plugins/run-bingo.ts";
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

function reportError(error: unknown) {
  console.error(error instanceof Error ? error.message : String(error));
  return 1;
}

/**
 * Re-apply the composed preset the way `vp run bingo` does, including the
 * dependency manifest. Transition never uses Bingo's CLI, so a matching
 * `repository` field cannot take the fork path.
 */
export async function runVitePlusBaseTransition(
  directory = ".",
  skipScripts = false,
): Promise<number> {
  try {
    const require = createRequire(import.meta.url);
    const templatePackageData = JSON.parse(
      await readFile(require.resolve("@jaykingson/vite-plus-base/package.json"), "utf8"),
    ) as { name: string; version: string };

    console.log(
      `Running ${templatePackageData.name}@${templatePackageData.version} in transition mode`,
    );
    await runBingo(directory, { mode: "transition", skipScripts });
    return 0;
  } catch (error) {
    return reportError(error);
  }
}

/**
 * Bin entry for `vp create @jaykingson:monorepo` (`vite-plus-base`).
 * Setup and transition both call {@link runBingo}: the default preset plus
 * `bingo.plugins`, then `.vite-plus-base/manifest.json`.
 */
export async function runVitePlusBaseTemplate(args = process.argv.slice(2)): Promise<number> {
  try {
    const invocation = readInvocation(args);

    if (invocation.help) {
      if (!process.argv.some((arg) => arg === "--mode" || arg.startsWith("--mode="))) {
        process.argv.push("--mode", "setup");
      }

      return await runTemplateCLI(template);
    }

    if (invocation.mode === "transition") {
      return await runVitePlusBaseTransition(invocation.directory, invocation.skipScripts);
    }

    await runBingo(invocation.directory, {
      mode: "setup",
      skipScripts: invocation.skipScripts,
    });
    return 0;
  } catch (error) {
    return reportError(error);
  }
}
