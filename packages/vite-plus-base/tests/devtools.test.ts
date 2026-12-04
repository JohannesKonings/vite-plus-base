import { readFileSync } from "node:fs";

import { produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import { devtoolsAgentDoc } from "../template/src/blocks/blockDevtools/devtoolsDoc.ts";
import {
  DEVTOOLS_PACKAGES,
  DEVTOOLS_TASK_COMMAND,
  defaultWorkspaceViteConfig,
  patchWorkspaceViteConfig,
} from "../template/src/blocks/blockDevtools/patchWorkspaceViteConfig.ts";
import template from "../template/src/template.ts";

const stratumTemplate = template as unknown as Template;

const workspaceConfig = `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: {
      name: "app",
    },
  },
});
`;

describe("patchWorkspaceViteConfig", () => {
  it("adds a serve-only devtools option and a root devtools task", () => {
    const patched = patchWorkspaceViteConfig(workspaceConfig);

    expect(patched.status).toBe("patched");
    if (patched.status !== "patched") {
      return;
    }

    expect(patched.source).toContain('apply: "serve"');
    expect(patched.source).toContain('embeddedVisibility: "passive"');
    expect(patched.source).toContain(`command: "${DEVTOOLS_TASK_COMMAND}"`);
    expect(patched.source).toContain("cache: false");
    expect(patched.source).toContain('name: "app"');
    expect(patchWorkspaceViteConfig(patched.source).status).toBe("unchanged");
  });

  it("adds the task beside existing run tasks without replacing devtools", () => {
    const source = `export default defineWorkspaceConfig({
  devtools: { apply: "build" },
  run: {
    tasks: {
      build: "vp build",
    },
  },
});
`;

    const patched = patchWorkspaceViteConfig(source);
    expect(patched.status).toBe("patched");
    if (patched.status !== "patched") {
      return;
    }

    expect(patched.source).toContain('devtools: { apply: "build" }');
    expect(patched.source).toContain('build: "vp build"');
    expect(patched.source).toContain(`command: "${DEVTOOLS_TASK_COMMAND}"`);
  });

  it("skips configs that do not call defineWorkspaceConfig", () => {
    expect(patchWorkspaceViteConfig("export default defineConfig({});").status).toBe("skipped");
  });

  it("leaves the base repo root config unchanged", () => {
    const source = readFileSync(new URL("../../../vite.config.ts", import.meta.url), "utf8");
    expect(patchWorkspaceViteConfig(source).status).toBe("unchanged");
  });
});

describe("Vite DevTools block", () => {
  it("pins the same ranges as the pnpm catalog", () => {
    const catalog = readFileSync(new URL("../../../pnpm-workspace.yaml", import.meta.url), "utf8");

    for (const [name, version] of Object.entries(DEVTOOLS_PACKAGES)) {
      expect(catalog).toContain(`"${name}": ${version}`);
    }
  });

  it("writes the agent doc that the base repo dogfoods", () => {
    expect(readFileSync(new URL("../../../docs/agents/devtools.md", import.meta.url), "utf8")).toBe(
      devtoolsAgentDoc,
    );
  });

  it("enables devtools on an existing workspace config during transition", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: { preset: "default", name: "app" },
      files: {
        "package.json": JSON.stringify({
          name: "app",
          devDependencies: { vite: "catalog:" },
        }),
        "vite.config.ts": workspaceConfig,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies["@vitejs/devtools"]).toBe("^0.9.1");
    expect(pkg.devDependencies["@vitejs/devtools-vite-task"]).toBe("^0.9.1");
    expect(pkg.devDependencies.vite).toBe("catalog:");
    expect(creation.files?.["vite.config.ts"]).toContain('apply: "serve"');
    expect(creation.files?.["vite.config.ts"]).toContain(DEVTOOLS_TASK_COMMAND);
    const docs = creation.files?.docs;
    const agents =
      docs && typeof docs === "object" ? (docs as { agents?: unknown }).agents : undefined;
    const devtoolsDoc =
      agents && typeof agents === "object"
        ? (agents as { "devtools.md"?: unknown })["devtools.md"]
        : undefined;
    expect(devtoolsDoc).toBe(devtoolsAgentDoc);
  });

  it("keeps catalog specifiers already chosen by the package workspace", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: { preset: "default", name: "app" },
      files: {
        "package.json": JSON.stringify({
          name: "app",
          devDependencies: {
            vite: "catalog:",
            "@vitejs/devtools": "catalog:",
            "@vitejs/devtools-vite-task": "catalog:",
          },
        }),
        "vite.config.ts": defaultWorkspaceViteConfig(),
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies["@vitejs/devtools"]).toBe("catalog:");
    expect(pkg.devDependencies["@vitejs/devtools-vite-task"]).toBe("catalog:");
    expect(creation.files?.["vite.config.ts"]).toBeUndefined();
  });
});
