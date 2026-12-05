import { readFileSync } from "node:fs";
import { join } from "node:path";

import { defineJsonRenderSpec } from "@vitejs/devtools/json-render";
import type { Plugin } from "vite-plus";

import {
  MANIFEST_RELATIVE_PATH,
  parseManifest,
  type ManifestDependency,
} from "../template/src/blocks/blockPackageJson/manifest.ts";

export type DependencyPanelRow = {
  name: string;
  range: string;
  current: string;
  owner: string;
  status: string;
  drift: string;
};

export type DependencyPanelModel =
  | { kind: "missing" }
  | { kind: "invalid" }
  | { kind: "dependencies"; rows: DependencyPanelRow[]; driftCount: number };

type PackageManifest = {
  dependencies?: Record<string, unknown>;
  devDependencies?: Record<string, unknown>;
};

type DependencyPanelContext = {
  viteConfig: { root: string };
  createJsonRenderer: (spec: ReturnType<typeof dependencyPanelSpec>) => { view: unknown };
  docks: {
    register: (entry: {
      id: string;
      title: string;
      icon: string;
      type: "json-render";
      view: unknown;
      badge?: string;
    }) => void;
  };
};

export function readDependencyPanel(root: string): DependencyPanelModel {
  let source: string;
  try {
    source = readFileSync(join(root, MANIFEST_RELATIVE_PATH), "utf8");
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" ? { kind: "missing" } : { kind: "invalid" };
  }

  const manifest = parseManifest(source);
  if (!manifest) {
    return { kind: "invalid" };
  }

  const packageManifest = readPackageManifest(join(root, "package.json"));
  const rows = manifest.dependencies.map((dependency) => panelRow(dependency, packageManifest));

  return {
    kind: "dependencies",
    rows,
    driftCount: rows.filter((row) => row.drift === "missing").length,
  };
}

export function dependencyPanelSpec(model: DependencyPanelModel): {
  root: string;
  elements: Record<string, { type: string; props?: Record<string, unknown>; children?: string[] }>;
} {
  if (model.kind === "missing") {
    return hintSpec("Run `vp run bingo` to write .vite-plus-base/manifest.json.");
  }

  if (model.kind === "invalid") {
    return hintSpec(
      ".vite-plus-base/manifest.json could not be read. Run `vp run bingo` to rewrite it.",
    );
  }

  if (model.rows.length === 0) {
    return hintSpec("No block-declared dependencies yet.");
  }

  return defineJsonRenderSpec({
    root: "root",
    elements: {
      root: {
        type: "Stack",
        props: { direction: "column", gap: 12, padding: 12 },
        children: ["title", "summary", "table"],
      },
      title: {
        type: "Text",
        props: { text: "Dependencies", variant: "heading" },
      },
      summary: {
        type: "Text",
        props: {
          text:
            model.driftCount === 0
              ? "Declared ranges come from bingo blocks. The current specifier is the one in package.json."
              : `${model.driftCount} declared ${model.driftCount === 1 ? "dependency is" : "dependencies are"} missing from package.json.`,
          variant: "caption",
        },
      },
      table: {
        type: "DataTable",
        props: {
          columns: [
            { key: "name", label: "Package" },
            { key: "range", label: "Declared" },
            { key: "current", label: "Current" },
            { key: "owner", label: "Owner" },
            { key: "status", label: "Status" },
            { key: "drift", label: "Drift" },
          ],
          rows: model.rows,
          height: 480,
        },
      },
    },
  });
}

export function vitePlusBaseDevtoolsPlugin(): Plugin {
  const plugin = {
    name: "vite-plus-base",
    apply: "serve" as const,
    devtools: {
      setup(ctx: DependencyPanelContext) {
        const model = readDependencyPanel(ctx.viteConfig.root);
        const ui = ctx.createJsonRenderer(dependencyPanelSpec(model));
        ctx.docks.register({
          id: "vite-plus-base",
          title: "Vite+ Base",
          icon: "ph:package-duotone",
          type: "json-render",
          view: ui.view,
          ...(model.kind === "dependencies" && model.driftCount > 0
            ? { badge: String(model.driftCount) }
            : {}),
        });
      },
    },
  };

  return plugin as Plugin;
}

function hintSpec(text: string) {
  return defineJsonRenderSpec({
    root: "root",
    elements: {
      root: {
        type: "Stack",
        props: { direction: "column", gap: 8, padding: 12 },
        children: ["title", "hint"],
      },
      title: {
        type: "Text",
        props: { text: "Dependencies", variant: "heading" },
      },
      hint: {
        type: "Text",
        props: { text },
      },
    },
  });
}

function panelRow(dependency: ManifestDependency, manifest: PackageManifest): DependencyPanelRow {
  const current =
    specifier(manifest.devDependencies, dependency.name) ??
    specifier(manifest.dependencies, dependency.name);

  return {
    name: dependency.name,
    range: dependency.range,
    current: current ?? "missing",
    owner: dependency.owner,
    status: dependency.status,
    drift: current == null ? "missing" : "",
  };
}

function specifier(record: Record<string, unknown> | undefined, name: string): string | undefined {
  const value = record?.[name];
  return typeof value === "string" ? value : undefined;
}

function readPackageManifest(packageJsonPath: string): PackageManifest {
  try {
    return JSON.parse(readFileSync(packageJsonPath, "utf8")) as PackageManifest;
  } catch {
    return {};
  }
}
