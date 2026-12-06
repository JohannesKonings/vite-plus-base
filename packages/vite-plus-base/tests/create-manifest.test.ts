import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

describe("@jaykingson/create", () => {
  it("publishes the org manifest that points monorepo at the base package", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../../create/package.json", import.meta.url), "utf8"),
    ) as {
      name: string;
      version: string;
      bin?: unknown;
      createConfig?: {
        templates?: Array<{
          name: string;
          description: string;
          template: string;
          monorepo?: boolean;
        }>;
        plugins?: Array<{ name: string; description: string }>;
      };
    };

    expect(manifest.name).toBe("@jaykingson/create");
    expect(manifest.version).toBe("0.0.2");
    expect(manifest.bin).toBeUndefined();
    expect(manifest.createConfig?.templates).toEqual([
      {
        name: "monorepo",
        description: "vite-plus-base monorepo (Vite+ + bingo blocks)",
        template: "@jaykingson/vite-plus-base",
        monorepo: true,
      },
    ]);
    const plugins = manifest.createConfig?.plugins ?? [];
    expect(plugins.length).toBeGreaterThan(0);
    for (const plugin of plugins) {
      expect(plugin.name.length).toBeGreaterThan(0);
      expect(plugin.description.length).toBeGreaterThan(0);
      expect(plugin.name).not.toContain("example-toolbox");
    }
  });
});
