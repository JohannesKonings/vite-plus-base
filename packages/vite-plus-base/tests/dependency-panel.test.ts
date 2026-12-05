import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import {
  dependencyPanelSpec,
  readDependencyPanel,
  vitePlusBaseDevtoolsPlugin,
} from "../src/dependency-panel.ts";
import { workspaceDefaults } from "../src/presets.ts";

describe("Vite+ Base dependency panel", () => {
  it("registers a serve-only dock", () => {
    const plugin = vitePlusBaseDevtoolsPlugin() as {
      name: string;
      apply?: string;
      devtools?: { setup: (ctx: unknown) => void };
    };
    expect(plugin.name).toBe("vite-plus-base");
    expect(plugin.apply).toBe("serve");
    expect(workspaceDefaults.plugins).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "vite-plus-base", apply: "serve" })]),
    );

    const registered: { id?: string; title?: string; type?: string }[] = [];
    plugin.devtools?.setup({
      viteConfig: { root: "/missing" },
      createJsonRenderer: (spec: { elements: { hint?: { props?: { text?: string } } } }) => {
        expect(spec.elements.hint?.props?.text).toContain("vp run bingo");
        return { view: { id: "view" } };
      },
      docks: {
        register(entry: { id?: string; title?: string; type?: string }) {
          registered.push(entry);
        },
      },
    });
    expect(registered).toEqual([
      expect.objectContaining({
        id: "vite-plus-base",
        title: "Vite+ Base",
        type: "json-render",
      }),
    ]);
  });

  it("lists manifest dependencies and flags a missing current specifier", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "vite-plus-base-panel-"));
    await mkdir(path.join(root, ".vite-plus-base"));
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({
        devDependencies: { "kept-dep": "catalog:" },
      }),
    );
    await writeFile(
      path.join(root, ".vite-plus-base", "manifest.json"),
      JSON.stringify({
        version: 1,
        dependencies: [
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
        ],
      }),
    );

    const model = readDependencyPanel(root);
    expect(model).toEqual({
      kind: "dependencies",
      driftCount: 1,
      rows: [
        {
          name: "example-preflight",
          range: "^2.0.0",
          current: "missing",
          owner: "example-bingo-blocks:example-preflight",
          status: "added",
          drift: "missing",
        },
        {
          name: "kept-dep",
          range: "^9.9.9",
          current: "catalog:",
          owner: "example-bingo-blocks:example-preflight",
          status: "repo-owned",
          drift: "",
        },
      ],
    });

    const spec = dependencyPanelSpec(model);
    const table = spec.elements.table;
    if (!table || model.kind !== "dependencies") {
      throw new Error("expected a dependency table");
    }
    expect(table.props).toMatchObject({ rows: model.rows });
  });
});
