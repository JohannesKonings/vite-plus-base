import { base } from "../base.ts";
import { blockAgentSkills } from "../blocks/blockAgentSkills/blockAgentSkills.ts";
import { blockDevtools } from "../blocks/blockDevtools/blockDevtools.ts";
import { blockGitHooks } from "../blocks/blockGitHooks.ts";
import { blockGitHubActionsCI } from "../blocks/blockGitHubActionsCI/blockGitHubActionsCI.ts";
import { ownBlock } from "../blocks/blockPackageJson/dependency-owner.ts";
import { blockPackageJsonBlock } from "../blocks/blockPackageJson/blockPackageJson.ts";
import { baseOwner } from "../blocks/blockPackageJson/manifest.ts";
import { blockRenovate } from "../blocks/blockRenovate/blockRenovate.ts";
import { blockRemoveFiles } from "../blocks/blockRemoveFiles/blockRemoveFiles.ts";
import { blockTypeScript } from "../blocks/blockTypeScript.ts";
import { blockVSCode } from "../blocks/blockVSCode.ts";
import type { LoadedToolboxBlock } from "../blocks/intake/loadToolboxBlocks.ts";

const baseBlocks = [
  blockGitHooks,
  blockRenovate,
  blockAgentSkills,
  blockGitHubActionsCI,
  blockTypeScript,
  blockDevtools,
  blockVSCode,
  blockRemoveFiles,
];

export function createPresetDefault(toolboxBlocks: readonly LoadedToolboxBlock[] = []) {
  return base.createPreset({
    about: {
      name: "Default",
    },
    blocks: [
      blockPackageJsonBlock,
      ...baseBlocks.map((block) => ownBlock(block, baseOwner(block))),
      ...toolboxBlocks.map((entry) => ownBlock(entry.block as typeof blockGitHooks, entry.owner)),
    ],
  });
}

export const presetDefault = createPresetDefault();
