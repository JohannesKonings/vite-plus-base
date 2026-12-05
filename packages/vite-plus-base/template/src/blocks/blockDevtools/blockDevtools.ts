import { base } from "../../base.ts";
import { devtoolsAgentDoc } from "./devtoolsDoc.ts";

function devtoolsDocs() {
  return {
    files: {
      docs: {
        agents: {
          "devtools.md": devtoolsAgentDoc,
        },
      },
    },
    suggestions: [
      "Vite DevTools comes from defineWorkspaceConfig. Run `vp run devtools` and use the Vite Task panel at /__devtools/.",
    ],
  };
}

export const blockDevtools = base.createBlock({
  about: {
    name: "Vite DevTools",
  },
  produce() {
    return devtoolsDocs();
  },
  transition() {
    return devtoolsDocs();
  },
});
