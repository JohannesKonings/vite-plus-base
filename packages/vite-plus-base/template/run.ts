import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";

import { runTemplateCLI, type Template } from "bingo";

import { runBingo } from "./src/plugins/run-bingo.ts";
import { pluginSelectionHelp, selectSetupPlugins } from "./src/plugins/select-plugins.ts";
import { wireSelectedPlugins } from "./src/plugins/wire-plugins.ts";
import templateSource from "./src/template.ts";

const template = templateSource as unknown as Template;

type Mode = "setup" | "transition";

export interface TemplateInvocation {
  directory: string;
  help: boolean;
  mode: Mode;
  noPlugins: boolean;
  offline: boolean;
  pluginIds?: string[];
  pluginsSpecified: boolean;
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
      "no-plugins": { type: "boolean" },
      offline: { type: "boolean" },
      plugins: { type: "string", multiple: true },
      preset: { type: "string" },
      "skip-files": { type: "boolean" },
      "skip-requests": { type: "boolean" },
      "skip-scripts": { type: "boolean" },
    },
    strict: false,
  });

  const noPlugins = values["no-plugins"] === true;
  const pluginIds = readPluginIds(values.plugins);
  if (noPlugins && pluginIds !== undefined) {
    throw new Error("Use either --plugins or --no-plugins.");
  }

  return {
    directory: typeof values.directory === "string" ? values.directory : ".",
    help,
    mode: readMode(values.mode),
    noPlugins,
    offline: booleanOption(values.offline, true),
    pluginIds,
    pluginsSpecified: noPlugins || pluginIds !== undefined,
    preset: typeof values.preset === "string" ? values.preset : undefined,
    skipFiles: booleanOption(values["skip-files"], false),
    skipRequests: booleanOption(values["skip-requests"], true),
    skipScripts: booleanOption(values["skip-scripts"], false),
  };
}

function readPluginIds(
  value: string | boolean | readonly (string | boolean)[] | undefined,
): string[] | undefined {
  if (value === undefined || typeof value === "boolean") {
    return undefined;
  }

  const entries = Array.isArray(value) ? value : [value];
  const parts = entries.flatMap((entry) => {
    if (typeof entry !== "string") {
      return [];
    }

    return entry
      .split(",")
      .map((id) => id.trim())
      .filter((id) => id.length > 0);
  });
  return [...new Set(parts)];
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

function runVp(directory: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("vp", args, { cwd: directory, stdio: "inherit" });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`vp ${args.join(" ")} failed with exit code ${code ?? "none"}.`));
    });
  });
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
      console.log(pluginSelectionHelp());
      console.log("");
      if (!process.argv.some((arg) => arg === "--mode" || arg.startsWith("--mode="))) {
        process.argv.push("--mode", "setup");
      }

      return await runTemplateCLI(template);
    }

    if (invocation.mode === "transition") {
      return await runVitePlusBaseTransition(invocation.directory, invocation.skipScripts);
    }

    const plugins = await selectSetupPlugins({
      explicit: invocation.pluginsSpecified,
      ids: invocation.noPlugins ? [] : invocation.pluginIds,
      tty: Boolean(process.stdin.isTTY && process.stdout.isTTY),
    });

    if (plugins.length === 0) {
      await runBingo(invocation.directory, {
        mode: "setup",
        skipScripts: invocation.skipScripts,
      });
      return 0;
    }

    const directory = path.resolve(invocation.directory);
    await mkdir(directory, { recursive: true });
    console.log(`Selected plugins: ${plugins.map((plugin) => plugin.id).join(", ")}`);
    await runBingo(directory, { mode: "setup", skipScripts: true });
    await wireSelectedPlugins(directory, plugins);
    if (!invocation.skipScripts) {
      console.log("Installing plugin dependencies");
      await runVp(directory, ["install"]);
    }
    await runBingo(directory, {
      mode: "setup",
      skipScripts: invocation.skipScripts,
    });
    return 0;
  } catch (error) {
    return reportError(error);
  }
}
