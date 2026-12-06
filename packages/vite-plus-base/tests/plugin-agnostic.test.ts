import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

/**
 * Forbidden names are built by concatenation so this file does not itself
 * contain the text it forbids.
 */
const FORBIDDEN_WORD = "tool" + "box";
const CONCRETE_PLUGIN_NAMES = [`cdk-${FORBIDDEN_WORD}`, `webapp-${FORBIDDEN_WORD}`];

const SKIP_DIRECTORIES = new Set(["node_modules", "dist", "coverage"]);

describe("plugin-agnostic base", () => {
  it("does not keep a hardcoded plugin list", async () => {
    const root = packageRoot();
    await expect(stat(path.join(root, "template/src/plugins/create-plugins.ts"))).rejects.toThrow();
  });

  it("does not name a concrete plugin in source, template, tests, or docs", async () => {
    const hits = await findNames(packageRoot(), CONCRETE_PLUGIN_NAMES);
    expect(hits).toEqual([]);
  });

  it("does not use the forbidden concept word in source, template, tests, or docs", async () => {
    const hits = await findNames(packageRoot(), [FORBIDDEN_WORD]);
    expect(hits).toEqual([]);
  });
});

function packageRoot(): string {
  return fileURLToPath(new URL("..", import.meta.url));
}

async function findNames(directory: string, names: readonly string[]): Promise<string[]> {
  const hits: string[] = [];
  const entries = await readdir(directory, { withFileTypes: true });

  for (const entry of entries) {
    if (SKIP_DIRECTORIES.has(entry.name)) {
      continue;
    }

    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      hits.push(...(await findNames(fullPath, names)));
      continue;
    }

    if (!entry.isFile()) {
      continue;
    }

    let source: string;
    try {
      source = await readFile(fullPath, "utf8");
    } catch {
      continue;
    }

    for (const name of names) {
      if (source.includes(name)) {
        hits.push(`${path.relative(packageRoot(), fullPath)} contains ${name}`);
      }
    }
  }

  return hits;
}
