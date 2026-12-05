import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DevTools } from "@vitejs/devtools";
import type { Plugin, PluginOption, ViteUserConfig } from "vite-plus";
import { vitePlusVitestPanel } from "./vitest-panel.ts";

// Vite's `devtools` option imports `@vitejs/devtools` from vite-plus-core.
// That import cannot see a dependency of this package. Importing here resolves
// both packages from `@jaykingson/vite-plus-base`, and `cwd` is this package
// so Vite Task is discovered beside it rather than at the consumer root.
const require = createRequire(import.meta.url);

function basePackageRoot(): string {
  let directory = dirname(fileURLToPath(import.meta.url));

  for (let depth = 0; depth < 6; depth += 1) {
    try {
      const pkg = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")) as {
        name?: string;
      };
      if (pkg.name === "@jaykingson/vite-plus-base") {
        return directory;
      }
    } catch {
      // Keep walking until the published or source package root.
    }

    const parent = dirname(directory);
    if (parent === directory) {
      break;
    }
    directory = parent;
  }

  throw new Error("Could not find the @jaykingson/vite-plus-base package root.");
}

// Rolldown's viewer records build data only when VITE_DEVTOOLS_ROLLDOWN=true.
// Leaving its apply unset keeps that opt-in working. The default build skips it.
const BUILD_CAPABLE_DEVTOOLS = new Set(["vite:devtools:rolldown-ui"]);

const devtoolsPackages = [
  "@vitejs/devtools-oxc/vite",
  "@vitejs/devtools-rolldown/package.json",
  "@vitejs/devtools-vite/package.json",
  "@vitejs/devtools-vite-task/package.json",
  "@vitejs/devtools-vite-task/vite",
  "@vitejs/devtools-vitest/package.json",
] as const;

function limitDevtoolsToServe(plugins: Plugin[]): Plugin[] {
  for (const plugin of plugins) {
    if (plugin.apply == null && !BUILD_CAPABLE_DEVTOOLS.has(plugin.name)) {
      plugin.apply = "serve";
    }
  }

  return plugins;
}

function workspaceDevtools(): PluginOption {
  for (const specifier of devtoolsPackages) {
    require.resolve(specifier);
  }

  return DevTools({
    cwd: basePackageRoot(),
    embeddedVisibility: "passive",
    // The built-in Vitest launcher only appears when `vitest` resolves at the
    // Vite root. This package starts Vite+'s bundled Vitest instead.
    builtinDevTools: { integrations: { vitest: false } },
  }).then(limitDevtoolsToServe);
}

// `--open` spawns wslview (WSL) or xdg-open. A missing binary logs
// `spawn … ENOENT` after startup, and Vite's Local line is only `/`, which
// 404s at a workspace root. Print the full DevTools URL instead.
function devtoolsUrlPlugin(): Plugin {
  return {
    name: "vite-plus-base:devtools-url",
    apply: "serve",
    configureServer(server) {
      const printUrls = server.printUrls.bind(server);
      server.printUrls = () => {
        printUrls();
        const local = server.resolvedUrls?.local[0];
        if (!local) {
          return;
        }
        const url = new URL("/__devtools/", local).href;
        server.config.logger.info(`  ➜  Vite DevTools: ${url}`);
      };
    },
  };
}

export const sharedDefaults: ViteUserConfig = {
  fmt: {},
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
};

export const workspaceDefaults: ViteUserConfig = {
  ...sharedDefaults,
  staged: {
    "*": "vp check --fix",
  },
  lint: {
    ...sharedDefaults.lint,
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
  },
  plugins: [workspaceDevtools(), vitePlusVitestPanel(), devtoolsUrlPlugin()],
  run: {
    cache: true,
    tasks: {
      bingo: {
        command: ["vp exec vite-plus-base-bingo", "vp check --fix"],
        cache: false,
      },
      devtools: {
        command: "vp dev .",
        cache: false,
      },
    },
  },
};

export const libraryDefaults: ViteUserConfig = {
  ...sharedDefaults,
  pack: {
    deps: {
      // tsdown <0.23 compatibility: resolve external dependency subpaths.
      // Remove to preserve subpath imports as written (the new default).
      // https://tsdown.dev/options/dependencies#deps-resolvedepsubpath
      resolveDepSubpath: true,
    },
    dts: {
      generator: "oxc",
    },
    exports: true,
  },
};
