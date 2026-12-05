import { base, blockPackageJson } from "../../src/bingo.ts";

export const blockWebApp = base.createBlock({
  about: { name: "web-app" },
  produce() {
    return {
      files: {
        "web-app.txt": "webapp files\n",
        "web-tasks.json": `${JSON.stringify({ tasks: ["preview"] }, null, 2)}\n`,
      },
      extensions: [
        blockPackageJson({
          properties: { devDependencies: { "webapp-kit": "^2.0.0" } },
        }),
      ],
    };
  },
});

export const blockWebExtra = base.createBlock({
  about: { name: "web-extra" },
  produce() {
    return {
      files: { "web-extra.txt": "extra\n" },
      extensions: [
        blockPackageJson({
          properties: { devDependencies: { "web-extra": "^1.0.0" } },
        }),
      ],
    };
  },
});

export function webPlugin() {
  return base.createPreset({
    about: { name: "web-plugin" },
    blocks: [blockWebApp, blockWebExtra],
  });
}
