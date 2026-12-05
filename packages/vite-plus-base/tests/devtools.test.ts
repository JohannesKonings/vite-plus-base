import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import { bingoBlocksDoc } from "../template/src/blocks/blockAgentSkills/bingoBlocksDoc.ts";
import { devtoolsAgentDoc } from "../template/src/blocks/blockDevtools/devtoolsDoc.ts";
import template from "../template/src/template.ts";

const stratumTemplate = template as unknown as Template;

describe("Vite DevTools dependencies", () => {
  it("pins catalog ranges on the base package, not the repo root", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const root = JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
    ) as { devDependencies?: Record<string, string> };
    const catalog = readFileSync(new URL("../../../pnpm-workspace.yaml", import.meta.url), "utf8");

    for (const name of [
      "@vitejs/devtools",
      "@vitejs/devtools-oxc",
      "@vitejs/devtools-rolldown",
      "@vitejs/devtools-vite",
      "@vitejs/devtools-vite-task",
      "@vitejs/devtools-vitest",
    ]) {
      expect(pkg.dependencies[name]).toBe("catalog:");
      expect(root.devDependencies?.[name]).toBeUndefined();
      expect(catalog).toContain(`"${name}": ^0.9.1`);
    }
  });

  it("resolves Vite Task from this package, not the repo root", () => {
    const fromPreset = createRequire(new URL("../src/presets.ts", import.meta.url));
    const devtoolsPackage = fromPreset.resolve("@vitejs/devtools/package.json");
    expect(devtoolsPackage).toContain("@vitejs/devtools");
    for (const name of [
      "@vitejs/devtools-rolldown",
      "@vitejs/devtools-vite",
      "@vitejs/devtools-vite-task",
      "@vitejs/devtools-vitest",
    ]) {
      expect(fromPreset.resolve(`${name}/package.json`)).toContain(name);
    }
    expect(fromPreset.resolve("@vitejs/devtools-oxc/vite")).toContain("@vitejs/devtools-oxc");
    expect(fromPreset.resolve("@vitejs/devtools-vite-task/vite")).toContain(
      "@vitejs/devtools-vite-task",
    );

    const { isPackageExists } = createRequire(devtoolsPackage)("local-pkg") as {
      isPackageExists: (name: string, options: { paths: string[] }) => boolean;
    };
    const packageRoot = dirname(fromPreset.resolve("@jaykingson/vite-plus-base/package.json"));
    const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

    expect(isPackageExists("@vitejs/devtools-vite-task", { paths: [packageRoot] })).toBe(true);
    expect(isPackageExists("@vitejs/devtools-vite-task", { paths: [repoRoot] })).toBe(false);
  });
});

describe("Vite DevTools block", () => {
  it("writes the agent doc that the base repo dogfoods", () => {
    expect(readFileSync(new URL("../../../docs/agents/devtools.md", import.meta.url), "utf8")).toBe(
      devtoolsAgentDoc,
    );
    expect(
      readFileSync(new URL("../../../docs/agents/bingo-blocks.md", import.meta.url), "utf8"),
    ).toBe(bingoBlocksDoc);
  });

  it("writes the doc without adding dependencies or a vite config", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: { preset: "default", name: "app" },
      files: {
        "package.json": JSON.stringify({
          name: "app",
          devDependencies: { vite: "catalog:" },
        }),
        "vite.config.ts": `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({});
`,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string) as {
      devDependencies: Record<string, string>;
    };
    expect(pkg.devDependencies["@vitejs/devtools"]).toBeUndefined();
    expect(pkg.devDependencies["@vitejs/devtools-vite-task"]).toBeUndefined();
    expect(pkg.devDependencies.vite).toBe("catalog:");
    expect(creation.files?.["vite.config.ts"]).toBeUndefined();

    const docs = creation.files?.docs;
    const agents =
      docs && typeof docs === "object" ? (docs as { agents?: unknown }).agents : undefined;
    const devtoolsDoc =
      agents && typeof agents === "object"
        ? (agents as { "devtools.md"?: unknown })["devtools.md"]
        : undefined;
    expect(devtoolsDoc).toBe(devtoolsAgentDoc);
  });
});
