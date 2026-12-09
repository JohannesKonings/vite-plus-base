import { describe, expect, it } from "vite-plus/test";

import { defineWorkspaceConfig } from "../src/index.ts";
import { definePlugin } from "../src/plugin.ts";
import {
  mergeWorkspaceRegistries,
  parseWorkspaceRegistrySource,
  readStashedRegistry,
  registryFromPlugin,
} from "../src/registry.ts";
import { withPrivate, withoutPrivate } from "../template/src/registry/sync-privacy.ts";

describe("workspace registry", () => {
  it("stashes apps and packages from defineWorkspaceConfig", () => {
    const config = defineWorkspaceConfig({
      bingo: { blockPackageJson: { name: "example" } },
      apps: { admin: {}, webapp: {} },
      packages: {
        "vite-plus-base": { public: true },
        auth: { public: false },
      },
    });

    expect(readStashedRegistry(config)).toEqual({
      apps: { admin: {}, webapp: {} },
      packages: {
        "vite-plus-base": { public: true },
        auth: { public: false },
      },
    });
  });

  it("parses object literals and ignores bingo", () => {
    const source = `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  packages: {
    "vite-plus-base": { public: true },
    create: { public: false },
  },
  apps: { web: {} },
  bingo: { blockPackageJson: { name: "repo" } },
});
`;

    expect(parseWorkspaceRegistrySource(source)).toEqual({
      apps: { web: {} },
      packages: {
        "vite-plus-base": { public: true },
        create: { public: false },
      },
    });
  });

  it("lets the root registry overwrite a plugin entry", () => {
    const plugin = definePlugin({
      apiVersion: 1,
      id: "sample-plugin",
      description: "Sample app",
      directories: ["apps/sample-app", "packages/auth"],
      packages: { auth: { public: true } },
      blocks: [],
      preset: { blocks: [] },
    });

    const fromPlugin = registryFromPlugin(plugin);
    expect(fromPlugin).toEqual({
      apps: { "sample-app": {} },
      packages: { auth: { public: true } },
    });

    expect(
      mergeWorkspaceRegistries([fromPlugin, { packages: { auth: { public: false } } }]),
    ).toEqual({
      apps: { "sample-app": {} },
      packages: { auth: { public: false } },
    });
  });

  it("syncs private without rewriting the rest of package.json", () => {
    const source = '{\n  "name": "auth",\n  "private": false,\n  "type": "module"\n}\n';
    expect(withPrivate(source)).toBe(
      '{\n  "name": "auth",\n  "private": true,\n  "type": "module"\n}\n',
    );
    expect(withoutPrivate(withPrivate('{\n  "name": "lib"\n}\n'))).toBe('{\n  "name": "lib"\n}\n');
    expect(withoutPrivate('{\n  "name": "lib",\n  "private": true\n}\n')).toBe(
      '{\n  "name": "lib"\n}\n',
    );
  });
});
