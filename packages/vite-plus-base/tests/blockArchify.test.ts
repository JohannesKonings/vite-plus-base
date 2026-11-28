import { readFileSync } from "node:fs";

import { produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import {
  ADD_ARCHIFY_OPTION,
  blockArchify,
} from "../template/src/blocks/blockArchify/blockArchify.ts";
import { ARCHIFY_SOURCE } from "../template/src/blocks/blockArchify/archifySource.ts";
import template from "../template/src/template.ts";

const stratumTemplate = template as unknown as Template;

function readNestedFile(files: Record<string, unknown> | undefined, pathSegments: string[]) {
  let current: unknown = files;

  for (const segment of pathSegments) {
    if (!current || typeof current !== "object") {
      return undefined;
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return typeof current === "string" ? current : undefined;
}

const manifest = JSON.parse(
  readFileSync(
    new URL("../template/src/blocks/blockArchify/vendored/manifest.json", import.meta.url),
    "utf8",
  ),
) as string[];

describe("blockArchify", () => {
  it("pins Archify v3.3.2 in one constant", () => {
    expect(ARCHIFY_SOURCE).toEqual({
      repository: "https://github.com/tt-a1i/archify",
      tag: "v3.3.2",
      sha: "a0199aab7bc1e87821c286f9b297afb8f98894ec",
    });
  });

  it("vendors the two skills without tests or screenshots", () => {
    expect(manifest).toContain("archify/SKILL.md");
    expect(manifest).toContain("archify/LICENSE");
    expect(manifest).toContain("archify/bin/archify.mjs");
    expect(manifest).toContain("archify/references/repository-authoring.md");
    expect(manifest).toContain("archify/examples/web-app.architecture.json");
    expect(manifest).toContain("archify/scripts/check-render-output.mjs");
    expect(manifest).toContain("archify/scripts/render-examples.mjs");
    expect(manifest).toContain("archify-pr/SKILL.md");
    expect(manifest).toContain("archify-pr/LICENSE");
    expect(manifest).toContain("archify-pr/bin/archify-pr.mjs");
    expect(manifest.some((relativePath) => relativePath.split("/").includes("test"))).toBe(false);
    expect(manifest.some((relativePath) => /\.(?:png|jpe?g|gif|webp)$/i.test(relativePath))).toBe(
      false,
    );
  });

  it("does not read the snapshot when the block is only probed", () => {
    const creation = (
      blockArchify as unknown as {
        produce: (context: { options: { preset: string } }) => { files?: unknown };
      }
    ).produce({ options: { preset: "default" } });

    expect(creation.files).toBeUndefined();
  });

  it("writes both skills when --add-archify is set and keeps other skills", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: {
        preset: "default",
        name: "app",
        [ADD_ARCHIFY_OPTION]: true,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const files = creation.files as Record<string, unknown>;
    expect(readNestedFile(files, [".agents", "skills", "archify", "SKILL.md"])).toContain(
      "name: archify",
    );
    expect(readNestedFile(files, [".agents", "skills", "archify", "LICENSE"])).toContain(
      "Apache License",
    );
    expect(readNestedFile(files, [".agents", "skills", "archify", "bin", "archify.mjs"])).toContain(
      "archify",
    );
    expect(readNestedFile(files, [".agents", "skills", "archify-pr", "SKILL.md"])).toContain(
      "name: archify-pr",
    );
    expect(readNestedFile(files, [".agents", "skills", "archify-pr", "LICENSE"])).toContain(
      "Apache License",
    );
    expect(
      readNestedFile(files, [".agents", "skills", "setup-matt-pocock-skills", "SKILL.md"]),
    ).toContain("setup-matt-pocock-skills");
    expect(creation.suggestions?.some((line) => line.includes(ARCHIFY_SOURCE.sha))).toBe(true);
  });
});
