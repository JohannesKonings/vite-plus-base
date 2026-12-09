import { produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import {
  mergeViteHooksGitignore,
  PRE_COMMIT_COMMAND,
  preCommitHookSource,
  VITE_HOOKS_DISPATCHER_GITIGNORE,
} from "../template/src/blocks/blockGitHooks.ts";
import template from "../template/src/template.ts";

const stratumTemplate = template as unknown as Template;

const packageJson = JSON.stringify({
  name: "app",
  version: "1.0.0",
  private: true,
  scripts: {
    check: "vp check",
  },
});

function readCreatedFile(entry: unknown) {
  if (typeof entry === "string") {
    return { contents: entry, executable: false };
  }

  if (Array.isArray(entry) && typeof entry[0] === "string") {
    const metadata = entry[1] as { executable?: boolean } | undefined;
    return { contents: entry[0], executable: metadata?.executable === true };
  }

  return undefined;
}

describe("mergeViteHooksGitignore", () => {
  it("seeds a starter gitignore when none exists", () => {
    expect(mergeViteHooksGitignore(undefined)).toBe(
      `node_modules\ndist\n.pnpm-store\n*.tsbuildinfo\n${VITE_HOOKS_DISPATCHER_GITIGNORE}\n`,
    );
  });

  it("replaces a directory-wide .vite-hooks ignore and keeps other lines", () => {
    expect(
      mergeViteHooksGitignore("node_modules\ndist\n.pnpm-store\n.vite-hooks\n*.tsbuildinfo\n"),
    ).toBe("node_modules\ndist\n.pnpm-store\n.vite-hooks/_\n*.tsbuildinfo\n");
  });

  it("collapses a broad ignore and an existing dispatcher line into one entry", () => {
    expect(mergeViteHooksGitignore(".vite-hooks\n.vite-hooks/_\nnode_modules\n")).toBe(
      ".vite-hooks/_\nnode_modules\n",
    );
  });

  it("leaves an unrelated .vite-hooks path ignore in place", () => {
    expect(mergeViteHooksGitignore(".vite-hooks/pre-commit\n")).toBe(
      ".vite-hooks/pre-commit\n.vite-hooks/_\n",
    );
  });
});

describe("blockGitHooks", () => {
  it("emits an executable pre-commit hook and prepare script in setup mode", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: { preset: "default", name: "app", packageData: JSON.parse(packageJson) },
      files: {
        "package.json": packageJson,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const hook = readCreatedFile(
      (creation.files?.[".vite-hooks"] as { "pre-commit"?: unknown } | undefined)?.["pre-commit"],
    );
    expect(PRE_COMMIT_COMMAND).toBe("vp staged && vp run check-all");
    expect(hook).toEqual({ contents: preCommitHookSource(), executable: true });
    expect(hook?.contents).toBe(`${PRE_COMMIT_COMMAND}\n`);
    expect(creation.files?.[".gitignore"]).toBe(
      "node_modules\ndist\n.pnpm-store\n*.tsbuildinfo\n.vite-hooks/_\n",
    );

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.scripts).toEqual({
      check: "vp check",
      prepare: "vp config",
      test: "vp test",
      "check-all": "vp check --continue-on-error && vp run check-packages && vp test",
    });
  });

  it("keeps an existing prepare script and rewrites the hook on transition", async () => {
    const packageWithPrepare = JSON.stringify({
      name: "app",
      version: "1.0.0",
      scripts: {
        prepare: "vp config && echo keep",
        check: "vp check",
      },
    });

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: {
        preset: "default",
        name: "app",
        packageData: JSON.parse(packageWithPrepare),
      },
      files: {
        "package.json": packageWithPrepare,
        ".gitignore": "node_modules\n.vite-hooks/\n",
        ".vite-hooks": {
          "pre-commit": ["vp check --fix && vpr -r test\n", { executable: true }],
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const hook = readCreatedFile(
      (creation.files?.[".vite-hooks"] as { "pre-commit"?: unknown } | undefined)?.["pre-commit"],
    );
    expect(hook?.contents).toBe(`${PRE_COMMIT_COMMAND}\n`);
    expect(creation.files?.[".gitignore"]).toBe("node_modules\n.vite-hooks/_\n");

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.scripts.prepare).toBe("vp config && echo keep");
    expect(pkg.scripts.check).toBe("vp check");
  });
});
