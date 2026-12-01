import cloudflare from "@cloudflare/oxlint-config";
import landminesRecommended from "@interfere/landmines/configs/recommended.json" with { type: "json" };
import { defineConfig, type ViteUserConfig } from "vite-plus";

type LintConfig = NonNullable<ViteUserConfig["lint"]>;

/**
 * Opt-in stricter lint for this repo only.
 *
 * Not loaded by `vp lint` or `vp check`. Nothing here is exported from
 * `@jaykingson/vite-plus-base`, so generated repos do not inherit it.
 *
 *   vp lint -c tooling/lint/strict-candidate.ts
 *
 * Johannes decides whether any of this becomes the root `vite.config.ts`
 * lint block. It stays off until then.
 *
 * The file extends `@cloudflare/oxlint-config` (which pulls in
 * `@nkzw/oxlint-config`, including the `quality` rules copied from
 * dmmulroy/anti-slop) and `@interfere/landmines` recommended. Rules the
 * evaluation says to skip are set to `"off"` here so a trial run shows the
 * recommended bar, not the full preset. See docs/lint-strictness-evaluation.md.
 */
export default defineConfig({
  lint: {
    extends: [cloudflare, landminesRecommended as LintConfig],
    env: cloudflare.env,
    ignorePatterns: ["**/node_modules/**", "**/dist/**"],
    options: {
      typeAware: true,
      typeCheck: false,
      reportUnusedDisableDirectives: "error",
    },
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: {
      "vite-plus/prefer-vite-plus-imports": "error",

      // Small correctness hits. Left at error on purpose.
      eqeqeq: "error",
      "no-useless-assignment": "error",
      "typescript/no-non-null-assertion": "error",
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/no-unsafe-assignment": "error",

      // Real findings, too many to flip to error in one step.
      "typescript/no-unsafe-type-assertion": "warn",
      "quality/no-chained-type-assertions": "warn",
      "quality/no-conditional-empty-object-spread": "warn",
      "quality/no-known-value-widening": "warn",

      // Measured, and a poor fit for this repo.
      "quality/no-unsafe-dictionary-type": "off",
      "@typescript-eslint/array-type": "off",
      "import/consistent-type-specifier-style": "off",
      "no-console": "off",
      "unicorn/prefer-import-meta-properties": "off",
      "unicorn/prefer-string-raw": "off",
      "unicorn/prefer-string-replace-all": "off",
    },
  },
});
