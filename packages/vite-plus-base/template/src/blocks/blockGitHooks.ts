import { z } from "zod";

import { base } from "../base.ts";
import { blockPackageJson } from "./blockPackageJson/blockPackageJson.ts";
import { intakeFile } from "./intake/intakeFile.ts";
import { intakeFileAsJson } from "./intake/intakeFileAsJson.ts";

/** Project-owned hook. The generated dispatcher under `.vite-hooks/_` is not committed. */
export const VITE_HOOKS_DIRECTORY = ".vite-hooks";
export const VITE_HOOKS_DISPATCHER_GITIGNORE = ".vite-hooks/_";
export const PRE_COMMIT_COMMAND = "vp staged && vpr -r test -- --changed";
export const PREPARE_SCRIPT = "vp config";

const BROAD_VITE_HOOKS_IGNORES = new Set([".vite-hooks", ".vite-hooks/"]);
const DISPATCHER_IGNORE_LINES = new Set([".vite-hooks/_", ".vite-hooks/_/"]);

/**
 * A new repository has no gitignore. `vp check` reads that file and otherwise
 * lints `node_modules`, where dependency syntax errors fail the check.
 */
const STARTER_GITIGNORE_LINES = [
  "node_modules",
  "dist",
  ".pnpm-store",
  "*.tsbuildinfo",
  VITE_HOOKS_DISPATCHER_GITIGNORE,
];

export function preCommitHookSource(): string {
  return `${PRE_COMMIT_COMMAND}\n`;
}

function preCommitHookFile(): [string, { executable: true }] {
  return [preCommitHookSource(), { executable: true }];
}

/**
 * Ignore only the generated dispatcher. A line that ignores all of `.vite-hooks`
 * would also drop the committed pre-commit script.
 */
export function mergeViteHooksGitignore(existing: string | undefined): string {
  const normalized = existing?.replace(/\r\n/g, "\n") ?? "";
  if (normalized.trim() === "") {
    return `${STARTER_GITIGNORE_LINES.join("\n")}\n`;
  }

  const lines = normalized.replace(/\n$/, "").split("\n");
  const result: string[] = [];
  let inserted = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (BROAD_VITE_HOOKS_IGNORES.has(trimmed) || DISPATCHER_IGNORE_LINES.has(trimmed)) {
      if (!inserted) {
        result.push(VITE_HOOKS_DISPATCHER_GITIGNORE);
        inserted = true;
      }
      continue;
    }

    result.push(line);
  }

  if (!inserted) {
    result.push(VITE_HOOKS_DISPATCHER_GITIGNORE);
  }

  return `${result.join("\n")}\n`;
}

function isScriptRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function packageJsonWithPrepare(packageData: Record<string, unknown> | undefined) {
  if (packageData?.scripts !== undefined && !isScriptRecord(packageData.scripts)) {
    return undefined;
  }

  const scripts = isScriptRecord(packageData?.scripts) ? packageData.scripts : undefined;
  if (typeof scripts?.prepare === "string") {
    return undefined;
  }

  return {
    ...packageData,
    scripts: {
      ...scripts,
      prepare: PREPARE_SCRIPT,
    },
  };
}

function blockGitHooksCreation({
  props,
  options,
}: {
  props: { gitignore?: string; packageData?: Record<string, unknown> };
  options: { packageData?: Record<string, unknown> };
}) {
  const packageData = props.packageData ?? options.packageData;
  const withPrepare = packageJsonWithPrepare(packageData);

  return {
    extensions: withPrepare
      ? [
          blockPackageJson({
            properties: {
              existingPackage: withPrepare,
            },
          }),
        ]
      : [],
    files: {
      ".gitignore": mergeViteHooksGitignore(props.gitignore),
      [VITE_HOOKS_DIRECTORY]: {
        "pre-commit": preCommitHookFile(),
      },
    },
  };
}

export const blockGitHooks = base.createBlock({
  about: {
    name: "Git Hooks",
  },
  props: {
    gitignore: z.string().optional(),
    packageData: z.record(z.string(), z.unknown()).optional(),
  },
  intake({ files }) {
    const packageData = intakeFileAsJson(files, ["package.json"]);
    const gitignore = intakeFile(files, [".gitignore"]);

    if (!packageData && !gitignore) {
      return undefined;
    }

    return {
      packageData,
      gitignore: gitignore?.[0],
    };
  },
  produce(context) {
    return blockGitHooksCreation(context);
  },
});
