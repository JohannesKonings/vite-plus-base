import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { parseArgs } from "node:util";

import { runTemplateCLI, type Template } from "bingo";

import { loadCreatePluginChoices } from "./src/plugins/create-manifest.ts";
import { canResolvePlugin, loadPluginPackage } from "./src/plugins/load-plugin.ts";
import { resolvePluginOptionValues, splitPluginOptionArgs } from "./src/plugins/plugin-options.ts";
import { runBingo } from "./src/plugins/run-bingo.ts";
import { pluginSelectionHelp, selectPluginPackageNames } from "./src/plugins/select-plugins.ts";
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
  pluginOptionFlags: Record<string, Record<string, string>>;
  pluginPackages?: string[];
  pluginsSpecified: boolean;
  preset?: string;
  skipFiles: boolean;
  skipRequests: boolean;
  skipScripts: boolean;
}

export function readInvocation(args = process.argv.slice(2)): TemplateInvocation {
  const split = splitPluginOptionArgs(args);
  const help = split.args.includes("--help") || split.args.includes("--version");
  const { values } = parseArgs({
    args: split.args,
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
  const pluginPackages = readPluginPackages(values.plugins);
  if (noPlugins && pluginPackages !== undefined) {
    throw new Error("Use either --plugins or --no-plugins.");
  }

  return {
    directory: typeof values.directory === "string" ? values.directory : ".",
    help,
    mode: readMode(values.mode),
    noPlugins,
    offline: booleanOption(values.offline, true),
    pluginOptionFlags: split.flags,
    pluginPackages,
    pluginsSpecified: noPlugins || pluginPackages !== undefined,
    preset: typeof values.preset === "string" ? values.preset : undefined,
    skipFiles: booleanOption(values["skip-files"], false),
    skipRequests: booleanOption(values["skip-requests"], true),
    skipScripts: booleanOption(values["skip-scripts"], false),
  };
}

function readPluginPackages(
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

async function addUnresolvedPluginDependencies(
  directory: string,
  packageNames: readonly string[],
): Promise<void> {
  const manifestPath = path.join(directory, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    devDependencies?: Record<string, string>;
  };
  const devDependencies = { ...manifest.devDependencies };
  for (const name of packageNames) {
    if (devDependencies[name] === undefined) {
      devDependencies[name] = "*";
    }
  }
  await writeFile(manifestPath, `${JSON.stringify({ ...manifest, devDependencies }, null, 2)}\n`);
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

    const tty = Boolean(process.stdin.isTTY && process.stdout.isTTY);
    const packageNames = await selectPluginPackageNames({
      choices: invocation.pluginsSpecified
        ? []
        : await loadCreatePluginChoices(invocation.directory),
      explicit: invocation.pluginsSpecified,
      packageNames: invocation.noPlugins ? [] : invocation.pluginPackages,
      tty,
    });

    if (packageNames.length === 0) {
      await runBingo(invocation.directory, {
        mode: "setup",
        skipScripts: invocation.skipScripts,
      });
      return 0;
    }

    const directory = path.resolve(invocation.directory);
    await mkdir(directory, { recursive: true });
    await runBingo(directory, { mode: "setup", skipScripts: true });
    const missing = packageNames.filter((name) => !canResolvePlugin(name, directory));
    if (missing.length > 0) {
      if (invocation.skipScripts) {
        throw new Error(
          `Could not load ${missing.join(", ")}. Run setup without --skip-scripts so the package can be installed, or install it where the template can resolve <package>/vite-plus-base.`,
        );
      }
      await addUnresolvedPluginDependencies(directory, missing);
      console.log(`Installing ${missing.join(", ")}`);
      await runVp(directory, ["install", "--no-frozen-lockfile"]);
    }

    const plugins = await Promise.all(
      packageNames.map((name) => loadPluginPackage(name, directory)),
    );
    const optionValues = await resolvePluginOptionValues({
      flags: invocation.pluginOptionFlags,
      plugins,
      tty,
    });
    console.log(`Selected plugins: ${plugins.map((plugin) => plugin.packageName).join(", ")}`);
    await wireSelectedPlugins(directory, plugins, optionValues);
    if (!invocation.skipScripts) {
      console.log("Installing plugin dependencies");
      // Setup just edited package.json. CI defaults to a frozen lockfile, which
      // would reject that edit. The install has to rewrite pnpm-lock.yaml.
      await runVp(directory, ["install", "--no-frozen-lockfile"]);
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
