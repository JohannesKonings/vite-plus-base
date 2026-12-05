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
      "Vite DevTools comes from defineWorkspaceConfig. Run `vp run devtools`. The Vite Task panel and the Vite+ Base dependency panel are at /__devtools/.",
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
