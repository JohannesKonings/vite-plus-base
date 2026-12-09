import { z } from "zod";

import type { ViteUserConfig } from "vite-plus";

import type { WorkspaceRegistry } from "./registry.ts";

export const blockPackageJsonConfigSchema: z.ZodObject<{
  name: z.ZodString;
}> = z.object({
  name: z.string(),
});

export const glossaryMapEntrySchema: z.ZodObject<{
  glossary: z.ZodString;
  adr: z.ZodOptional<z.ZodString>;
  summary: z.ZodOptional<z.ZodString>;
}> = z.object({
  glossary: z.string(),
  adr: z.string().optional(),
  summary: z.string().optional(),
});

export const glossaryMapSchema: z.ZodRecord<z.ZodString, typeof glossaryMapEntrySchema> = z.record(
  z.string(),
  glossaryMapEntrySchema,
);

export const blockAgentSkillsConfigSchema: z.ZodObject<{
  glossaryMap: z.ZodOptional<typeof glossaryMapSchema>;
}> = z.object({
  glossaryMap: glossaryMapSchema.optional(),
});

export const blockGitHubActionsCIConfigSchema: z.ZodObject<{
  emitRelease: z.ZodOptional<z.ZodBoolean>;
  auth: z.ZodOptional<z.ZodEnum<{ oidc: "oidc"; token: "token" }>>;
  npmEnvironment: z.ZodOptional<z.ZodString>;
}> = z.object({
  emitRelease: z.boolean().optional(),
  auth: z.enum(["oidc", "token"]).optional(),
  npmEnvironment: z.string().optional(),
});

export const bingoConfigSchema: z.ZodObject<{
  blockPackageJson: typeof blockPackageJsonConfigSchema;
  blockAgentSkills: z.ZodOptional<typeof blockAgentSkillsConfigSchema>;
  blockGitHubActionsCI: z.ZodOptional<typeof blockGitHubActionsCIConfigSchema>;
}> = z.object({
  blockPackageJson: blockPackageJsonConfigSchema,
  blockAgentSkills: blockAgentSkillsConfigSchema.optional(),
  blockGitHubActionsCI: blockGitHubActionsCIConfigSchema.optional(),
});

export type BlockPackageJsonConfig = z.infer<typeof blockPackageJsonConfigSchema>;
export type BlockAgentSkillsConfig = z.infer<typeof blockAgentSkillsConfigSchema>;
export type BlockGitHubActionsCIConfig = z.infer<typeof blockGitHubActionsCIConfigSchema>;
export type GlossaryMapEntry = z.infer<typeof glossaryMapEntrySchema>;

/**
 * A block, a preset, or a nested array of those. Falsy entries are skipped,
 * matching Vite's `plugins` option. Kept as `unknown` so a plugin can pass
 * the Stratum block it created with `base.createBlock`.
 */
export type BingoPlugin = unknown;

export type BingoBlock = {
  about?: { name?: string };
  produce?: (context: { options: object; props: object }) => BingoCreation | undefined;
  transition?: (context: { options: object; props: object }) => BingoCreation | undefined;
};

export type BingoPreset = {
  about?: { name?: string };
  blocks: BingoBlock[];
};

export type BingoCreation = {
  extensions?: Array<{
    block?: BingoBlock;
    props?: { properties?: { devDependencies?: Record<string, string> } };
  }>;
  files?: Record<string, unknown>;
};

export type BingoExclude = string | object;

export type BingoPluginFields = {
  plugins?: BingoPlugin;
  exclude?: BingoExclude[];
};

export type BingoConfig = z.infer<typeof bingoConfigSchema> & BingoPluginFields;

export type PackageBingoConfig = BingoPluginFields;

export type PackageConfig = ViteUserConfig & {
  bingo?: PackageBingoConfig;
};

export type WorkspaceConfig = ViteUserConfig &
  WorkspaceRegistry & {
    bingo: BingoConfig;
  };
