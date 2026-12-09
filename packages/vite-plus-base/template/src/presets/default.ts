import { base } from "../base.ts";
import { blockAgentSkills } from "../blocks/blockAgentSkills/blockAgentSkills.ts";
import { blockChangesets } from "../blocks/blockChangesets/blockChangesets.ts";
import { blockDevtools } from "../blocks/blockDevtools/blockDevtools.ts";
import { blockGitHooks } from "../blocks/blockGitHooks.ts";
import { blockGitHubActionsCI } from "../blocks/blockGitHubActionsCI/blockGitHubActionsCI.ts";
import { blockPackageJson } from "../blocks/blockPackageJson/blockPackageJson.ts";
import { blockRenovate } from "../blocks/blockRenovate/blockRenovate.ts";
import { blockRemoveFiles } from "../blocks/blockRemoveFiles/blockRemoveFiles.ts";
import { blockScaffoldViteConfig } from "../blocks/blockScaffoldViteConfig.ts";
import { blockTypeScript } from "../blocks/blockTypeScript.ts";
import { blockVSCode } from "../blocks/blockVSCode.ts";

export const presetDefault = base.createPreset({
  about: {
    name: "Default",
  },
  blocks: [
    blockPackageJson,
    blockGitHooks,
    blockRenovate,
    blockAgentSkills,
    blockGitHubActionsCI,
    blockChangesets,
    blockTypeScript,
    blockDevtools,
    blockVSCode,
    blockScaffoldViteConfig,
    blockRemoveFiles,
  ],
});
