import { definePlugin } from "../../../src/plugin.ts";

function notesBlock(owner: string) {
  return {
    about: { name: "Example notes" },
    produce() {
      return {
        files: {
          "EXAMPLE.md": `# Example\n\nOwner: ${owner}\n`,
        },
      };
    },
  };
}

const examplePlugin = definePlugin({
  apiVersion: 1,
  id: "example-plugin",
  description: "Example plugin blocks for one application package.",
  directories: ["apps/example-app"],
  options: {
    owner: {
      type: "string",
      message: "Package owner",
      default: "ada",
    },
  },
  blocks: [notesBlock("ada")],
  preset(options) {
    return {
      about: { name: "@example/example-plugin" },
      blocks: [notesBlock(options.owner)],
    };
  },
});

export default examplePlugin;
