import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import { devtoolsAgentDoc } from "../template/src/blocks/blockDevtools/devtoolsDoc.ts";
import template from "../template/src/template.ts";
import { writeVitestUiRegister } from "../src/vitest-panel.ts";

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

  it("pins Vite+'s bundled Vitest on this package, not the repo root", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const root = JSON.parse(
      readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
    ) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
    const catalog = readFileSync(new URL("../../../pnpm-workspace.yaml", import.meta.url), "utf8");
    const fromPreset = createRequire(new URL("../src/presets.ts", import.meta.url));
    const vitePlus = JSON.parse(
      readFileSync(fromPreset.resolve("vite-plus/package.json"), "utf8"),
    ) as {
      dependencies: Record<string, string>;
    };
    const bundled = vitePlus.dependencies.vitest;

    expect(bundled).toBe("5.1.0");
    expect(pkg.dependencies.vitest).toBe("catalog:");
    expect(pkg.dependencies["@vitest/ui"]).toBe("catalog:");
    expect(root.dependencies?.vitest).toBeUndefined();
    expect(root.devDependencies?.vitest).toBeUndefined();
    expect(root.dependencies?.["@vitest/ui"]).toBeUndefined();
    expect(root.devDependencies?.["@vitest/ui"]).toBeUndefined();
    expect(catalog).toContain(`vitest: ${bundled}`);
    expect(catalog).toContain(`"@vitest/ui": ${bundled}`);
    expect(catalog).not.toContain("npm:@voidzero-dev/vite-plus-test");

    const vitest = JSON.parse(readFileSync(fromPreset.resolve("vitest/package.json"), "utf8")) as {
      version: string;
    };
    const ui = JSON.parse(readFileSync(fromPreset.resolve("@vitest/ui/package.json"), "utf8")) as {
      version: string;
    };
    expect(vitest.version).toBe(bundled);
    expect(ui.version).toBe(bundled);

    const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
    const devtoolsPackage = fromPreset.resolve("@vitejs/devtools/package.json");
    const { isPackageExists } = createRequire(devtoolsPackage)("local-pkg") as {
      isPackageExists: (name: string, options: { paths: string[] }) => boolean;
    };
    expect(isPackageExists("vitest", { paths: [repoRoot] })).toBe(false);
  });

  it("resolves @vitest/ui from this package outside the workspace root", () => {
    const register = writeVitestUiRegister();
    const directory = mkdtempSync(join(tmpdir(), "vite-plus-base-vitest-probe-"));
    const probe = join(directory, "probe.mjs");
    writeFileSync(
      probe,
      `const ui = await import("@vitest/ui/package.json", { with: { type: "json" } });
console.log(ui.default.version);
`,
    );
    const env = { PATH: process.env.PATH ?? "" };
    const withHook = spawnSync(process.execPath, ["--import", register, probe], {
      encoding: "utf8",
      env,
    });
    expect(withHook.status, withHook.stderr || withHook.stdout).toBe(0);
    expect(withHook.stdout.trim()).toBe("5.1.0");

    const withoutHook = spawnSync(process.execPath, [probe], { encoding: "utf8", env });
    expect(withoutHook.status).not.toBe(0);
  });
});

describe("Vite DevTools block", () => {
  it("writes the agent doc that the base repo dogfoods", () => {
    expect(readFileSync(new URL("../../../docs/agents/devtools.md", import.meta.url), "utf8")).toBe(
      devtoolsAgentDoc,
    );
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
    expect(pkg.devDependencies.vitest).toBeUndefined();
    expect(pkg.devDependencies["@vitest/ui"]).toBeUndefined();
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
