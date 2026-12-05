import { defineLibraryConfig } from "./src/index.ts";

// tsdown 0.23 writes plain string `exports` for an ESM-only build and does not
// add a `types` condition. Map each emitted `.mjs` path to `{ types, default }`
// so npm can see the declarations. The top-level `types` field is kept as-is:
// `exports.legacy` stays off, which would also emit `main` and `module`.
const handWrittenTypes: Record<string, string> = {
  "./bingo": "./template/bingo.d.ts",
  "./template/bin": "./template/bin/index.d.ts",
  "./template/bin/bingo": "./template/bin/bingo.d.ts",
};

function withTypeScriptConditions(
  packageExports: Record<string, unknown>,
): Record<string, unknown> {
  const next: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(packageExports)) {
    const types = handWrittenTypes[key];
    next[key] =
      types && typeof value === "string" && value.endsWith(".mjs")
        ? { types, default: value }
        : typeof value === "string" && value.endsWith(".mjs")
          ? { types: value.replace(/\.mjs$/, ".d.mts"), default: value }
          : value;
  }

  return next;
}

export default defineLibraryConfig({
  pack: {
    dts: {
      // Declarations for the Stratum entry are hand-written. Oxc cannot emit
      // them without collapsing block props.
      entry: ["src/index.ts"],
    },
    entry: {
      index: "src/index.ts",
      bingo: "template/src/bingo.ts",
      "template/bin/bingo": "template/bin/bingo.ts",
      "template/bin/index": "template/bin/index.ts",
    },
    exports: {
      bin: {
        "vite-plus-base-bingo": "./template/bin/bingo.ts",
        "vite-plus-base-template": "./template/bin/index.ts",
      },
      customExports: withTypeScriptConditions,
    },
  },
});
