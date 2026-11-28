import { base } from "./base.ts";
import { blockArchify } from "./blocks/blockArchify/blockArchify.ts";
import { presetDefault } from "./presets/default.ts";

export default base.createStratumTemplate({
  about: {
    name: "@jaykingson/vite-plus-base",
    description:
      "Add dependency-cruiser, Matt Pocock agent skills, TypeScript, GitHub engineering setup, and VS Code workspace settings for vite-plus-base projects. Opt in to Archify skills with --add-archify.",
  },
  blocks: [blockArchify],
  presets: [presetDefault],
});
