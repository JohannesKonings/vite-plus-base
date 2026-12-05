import { defineLibraryConfig } from "../vite-plus-base/src/index.ts";

export default defineLibraryConfig({
  pack: {
    entry: {
      bin: "src/bin.ts",
    },
    exports: {
      bin: {
        "create-vite-plus-base": "./src/bin.ts",
      },
    },
  },
});
