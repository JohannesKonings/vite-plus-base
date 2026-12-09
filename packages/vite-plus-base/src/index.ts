import { defineConfig as vpDefineConfig, type ViteUserConfig } from "vite-plus";

import { stashBingo } from "./bingo-options.ts";
import { mergeConfig } from "./merge-config.ts";
import { libraryDefaults, sharedDefaults, workspaceDefaults } from "./presets.ts";
import { assertWorkspaceRegistry, stashWorkspaceRegistry } from "./registry.ts";
import type { PackageConfig, WorkspaceConfig } from "./workspace-config.ts";

export { defineProject } from "vite-plus";
export type { LintPreset } from "./overrides.ts";
export { defineLintPreset, fmtOverride, lintOverride } from "./overrides.ts";
export { mergeConfig } from "./merge-config.ts";
export { libraryDefaults, sharedDefaults, workspaceDefaults } from "./presets.ts";
export {
  bingoConfigSchema,
  blockAgentSkillsConfigSchema,
  blockPackageJsonConfigSchema,
  glossaryMapEntrySchema,
  glossaryMapSchema,
} from "./workspace-config.ts";
export {
  workspaceAppEntrySchema,
  workspacePackageEntrySchema,
  workspaceRegistrySchema,
} from "./registry.ts";
export type { WorkspaceAppEntry, WorkspacePackageEntry, WorkspaceRegistry } from "./registry.ts";
export type {
  BingoBlock,
  BingoConfig,
  BingoExclude,
  BingoPlugin,
  BingoPreset,
  BlockAgentSkillsConfig,
  BlockPackageJsonConfig,
  GlossaryMapEntry,
  PackageBingoConfig,
  PackageConfig,
  WorkspaceConfig,
} from "./workspace-config.ts";
export {
  definePlugin,
  VITE_PLUS_BASE_PLUGIN_API_VERSION,
  VITE_PLUS_BASE_PLUGIN_SUBPATH,
} from "./plugin.ts";
export type {
  VitePlusBasePlugin,
  VitePlusBasePluginInput,
  VitePlusBasePluginOptions,
  VitePlusBasePluginPreset,
  VitePlusBasePluginPresetFunction,
  VitePlusBasePluginStringOption,
} from "./plugin.ts";

function withoutBingo<T extends { bingo?: unknown }>(config: T): Omit<T, "bingo"> {
  const { bingo: _bingo, ...rest } = config;
  return rest;
}

export function defineConfig(config: PackageConfig = {}): ViteUserConfig {
  return stashBingo(
    vpDefineConfig(mergeConfig(sharedDefaults, withoutBingo(config))),
    config.bingo,
  );
}

export function defineWorkspaceConfig({
  bingo,
  apps,
  packages,
  ...config
}: WorkspaceConfig): ViteUserConfig {
  const registry = assertWorkspaceRegistry({ apps, packages });
  return stashWorkspaceRegistry(
    stashBingo(vpDefineConfig(mergeConfig(workspaceDefaults, config)), bingo),
    registry,
  );
}

export function defineLibraryConfig(config: PackageConfig = {}): ViteUserConfig {
  return stashBingo(
    vpDefineConfig(mergeConfig(libraryDefaults, withoutBingo(config))),
    config.bingo,
  );
}

/** App defaults: the shared lint and fmt defaults, with no pack and no publish. */
export function defineApplicationConfig(config: PackageConfig = {}): ViteUserConfig {
  return stashBingo(
    vpDefineConfig(mergeConfig(sharedDefaults, withoutBingo(config))),
    config.bingo,
  );
}

export { vpDefineConfig as defineVitePlusConfig };
