import { base } from "./base.ts";
import type { LoadedToolboxBlock } from "./blocks/intake/loadToolboxBlocks.ts";
import { createPresetDefault } from "./presets/default.ts";

const about = {
  name: "@jaykingson/vite-plus-base",
  description:
    "Add dependency-cruiser, Matt Pocock agent skills, TypeScript, GitHub engineering setup, Vite+ commit hooks, a Vite DevTools agent doc, and VS Code workspace settings for vite-plus-base projects.",
};

export function createVitePlusBaseTemplate(toolboxBlocks: readonly LoadedToolboxBlock[] = []) {
  return base.createStratumTemplate({
    about,
    presets: [createPresetDefault(toolboxBlocks)],
  });
}

export default createVitePlusBaseTemplate();
