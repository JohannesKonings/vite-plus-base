import { mkdtemp, mkdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import { intakeForTransition } from "../template/src/blocks/intake/intakeForTransition.ts";
import { loadToolboxBlocks } from "../template/src/blocks/intake/loadToolboxBlocks.ts";
import { createVitePlusBaseTemplate } from "../template/src/template.ts";

const fixtures = fileURLToPath(new URL("./fixtures/", import.meta.url));

describe("toolbox blocks", () => {
  it("detects marked packages, adds a missing devDependency, and keeps an existing specifier", async () => {
    const directory = await consumerFixture();
    const files = await intakeForTransition(directory);
    const loaded = await loadToolboxBlocks({ directory, files });

    expect(loaded.map((entry) => entry.owner)).toEqual([
      "example-bingo-blocks:example-preflight",
      "zeta-bingo-blocks:zeta-tool",
    ]);

    const creation = await produceTemplate(
      createVitePlusBaseTemplate(loaded) as unknown as Template,
      {
        mode: "transition",
        options: { preset: "default" },
        files,
      } as unknown as Parameters<typeof produceTemplate>[1],
    );

    const pkg = JSON.parse(creation.files?.["package.json"] as string) as {
      devDependencies: Record<string, string>;
    };
    expect(pkg.devDependencies["example-preflight"]).toBe("^2.0.0");
    expect(pkg.devDependencies["kept-dep"]).toBe("catalog:");
    expect(pkg.devDependencies["zeta-tool"]).toBe("^1.0.0");
    expect(pkg.devDependencies.vite).toBe("catalog:");

    const manifest = JSON.parse(readManifest(creation.files)) as {
      version: number;
      dependencies: { name: string; range: string; owner: string; status: string }[];
    };
    expect(manifest.version).toBe(1);
    expect(manifest.dependencies.filter((entry) => entry.owner.startsWith("example-"))).toEqual([
      {
        name: "example-preflight",
        range: "^2.0.0",
        owner: "example-bingo-blocks:example-preflight",
        status: "added",
      },
      {
        name: "kept-dep",
        range: "^9.9.9",
        owner: "example-bingo-blocks:example-preflight",
        status: "repo-owned",
      },
    ]);
    expect(manifest.dependencies.find((entry) => entry.name === "zeta-tool")).toEqual({
      name: "zeta-tool",
      range: "^1.0.0",
      owner: "zeta-bingo-blocks:zeta-tool",
      status: "enforced",
    });
    expect(manifest.dependencies.map((entry) => entry.name)).toEqual(
      manifest.dependencies
        .map((entry) => entry.name)
        .sort((left, right) => left.localeCompare(right)),
    );

    const again = await produceTemplate(
      createVitePlusBaseTemplate(loaded) as unknown as Template,
      {
        mode: "transition",
        options: { preset: "default" },
        files,
      } as unknown as Parameters<typeof produceTemplate>[1],
    );
    expect(readManifest(again.files)).toBe(readManifest(creation.files));
  });

  it("names the package when a marked blocks module fails to load", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "vite-plus-base-blocks-"));
    await writeFile(
      path.join(directory, "package.json"),
      JSON.stringify({
        name: "consumer",
        devDependencies: { "broken-bingo-blocks": "1.0.0" },
      }),
    );
    await mkdir(path.join(directory, "node_modules", "broken-bingo-blocks"), { recursive: true });
    await writeFile(
      path.join(directory, "node_modules", "broken-bingo-blocks", "package.json"),
      JSON.stringify({
        name: "broken-bingo-blocks",
        type: "module",
        vitePlusBase: { blocks: "." },
        exports: { ".": "./index.mjs" },
      }),
    );
    await writeFile(
      path.join(directory, "node_modules", "broken-bingo-blocks", "index.mjs"),
      "throw new Error('blocks exploded');\n",
    );

    const files = await intakeForTransition(directory);
    await expect(loadToolboxBlocks({ directory, files })).rejects.toThrow(
      'Failed to load vite-plus-base blocks from "broken-bingo-blocks"',
    );
  });
});

async function consumerFixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "vite-plus-base-consumer-"));
  await mkdir(path.join(directory, "packages", "app"), { recursive: true });
  await mkdir(path.join(directory, "node_modules"), { recursive: true });
  await writeFile(path.join(directory, "pnpm-workspace.yaml"), "packages:\n  - packages/*\n");
  await writeFile(
    path.join(directory, "package.json"),
    JSON.stringify({
      name: "consumer",
      private: true,
      devDependencies: {
        "example-bingo-blocks": "0.0.0",
        "kept-dep": "catalog:",
        "plain-dep": "1.0.0",
        vite: "catalog:",
        "zeta-tool": "0.1.0",
      },
    }),
  );
  await writeFile(
    path.join(directory, "packages", "app", "package.json"),
    JSON.stringify({
      name: "app",
      devDependencies: {
        "example-bingo-blocks": "0.0.0",
        "zeta-bingo-blocks": "0.0.0",
      },
    }),
  );
  await symlink(
    path.join(fixtures, "example-bingo-blocks"),
    path.join(directory, "node_modules", "example-bingo-blocks"),
  );
  await symlink(
    path.join(fixtures, "zeta-bingo-blocks"),
    path.join(directory, "node_modules", "zeta-bingo-blocks"),
  );
  await mkdir(path.join(directory, "node_modules", "plain-dep"), { recursive: true });
  await writeFile(
    path.join(directory, "node_modules", "plain-dep", "package.json"),
    JSON.stringify({ name: "plain-dep", version: "1.0.0" }),
  );

  return directory;
}

type PublishedBingo = typeof import("../template/bingo.d.ts");

function toolboxAuthoring(api: Pick<PublishedBingo, "base" | "blockPackageJson">) {
  return api.base.createBlock({
    about: { name: "Example Preflight" },
    produce() {
      return {
        extensions: [
          api.blockPackageJson({
            properties: {
              devDependencies: { "example-preflight": "^2.0.0" },
              enforcedDevDependencies: ["example-preflight"],
            },
          }),
        ],
      };
    },
  });
}

void toolboxAuthoring;

function readManifest(files: { ".vite-plus-base"?: unknown } | undefined) {
  const directory = files?.[".vite-plus-base"];
  if (!directory || typeof directory !== "object") {
    throw new Error("expected .vite-plus-base directory");
  }

  const manifest = (directory as { "manifest.json"?: unknown })["manifest.json"];
  if (typeof manifest !== "string") {
    throw new Error("expected manifest.json");
  }

  return manifest;
}
