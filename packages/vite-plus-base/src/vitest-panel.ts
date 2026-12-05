import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { stripVTControlCharacters } from "node:util";
import type { Plugin } from "vite-plus";

// `@vitejs/devtools-vitest` draws its dock only when `vitest` resolves from the
// Vite project root. Vite+ does not install that name there: `vp test` uses the
// Vitest copy Vite+ bundles. `DevToolsVitestUI()` takes no path option, and
// `vp config` rejects the old `vitest` → `npm:@voidzero-dev/vite-plus-test` alias.
// This dock starts that same Vitest, plus `@vitest/ui` at the same version, from
// this package. Node would not find `@vitest/ui` from Vite+'s install layout, so
// the child process resolves it through a hook and skips Vitest's installer.

const require = createRequire(import.meta.url);

const VITEST_DEVTOOLS_BASE = "/__devtools-vitest/";
const VITEST_UI_PATH = "__vitest__/";
const PREFERRED_PORT = 51204;
const PORT_END = 51704;
const READY_TIMEOUT = 30_000;

interface VitestDevToolsContext {
  cwd?: string;
  views: {
    hostStatic: (base: string, directory: string) => void;
  };
}

interface VitestLaunch {
  command: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
}

type CreateProcessLauncher = (options: {
  id: string;
  title: string;
  groupId?: string;
  icon: string;
  label?: string;
  description?: string;
  buttonStart?: string;
  buttonLoading?: string;
  command?: { id?: string; title?: string; icon?: string };
  session?: { id?: string; title?: string; icon?: string };
  process: (payload: { root?: string }) => Promise<VitestLaunch>;
  serve?: {
    onReady: (session: { buffer?: string[] }) => Promise<string>;
  };
}) => {
  devtools: { setup: (ctx: VitestDevToolsContext) => Promise<void> };
};

export function bundledVitestBin(): string {
  return join(dirname(require.resolve("vitest/package.json")), "vitest.mjs");
}

export function writeVitestUiRegister(): string {
  const uiPackage = require.resolve("@vitest/ui/package.json");
  const directory = mkdtempSync(join(tmpdir(), "vite-plus-base-vitest-ui-"));
  const file = join(directory, "register.mjs");
  writeFileSync(
    file,
    `import { registerHooks, createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(${JSON.stringify(uiPackage)});

let resolving = false;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      !resolving &&
      (specifier === "@vitest/ui" || specifier.startsWith("@vitest/ui/"))
    ) {
      resolving = true;
      try {
        return {
          url: pathToFileURL(require.resolve(specifier)).href,
          shortCircuit: true,
        };
      } finally {
        resolving = false;
      }
    }
    return nextResolve(specifier, context);
  },
});
`,
  );
  return file;
}

function childEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value != null) {
      env[key] = value;
    }
  }
  env.VITEST_SKIP_INSTALL_CHECKS = "true";
  return env;
}

function freePort(port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "EADDRINUSE" && port < PORT_END) {
        resolve(freePort(port + 1));
        return;
      }
      reject(error);
    });
    server.listen(port, () => {
      server.close(() => resolve(port));
    });
  });
}

function resolveVitestUiUrl(url: string, output: string): string | undefined {
  const printed = stripVTControlCharacters(output).match(/UI started at (\S+)/)?.[1];
  if (!printed) {
    return undefined;
  }
  let token: string | null;
  try {
    token = new URL(printed).searchParams.get("token");
  } catch {
    return undefined;
  }
  if (!token) {
    return url;
  }
  const authenticated = new URL(url);
  authenticated.searchParams.set("token", token);
  return authenticated.href;
}

async function waitForVitestUi(url: string, getOutput: () => string): Promise<string | undefined> {
  const start = Date.now();
  while (Date.now() - start < READY_TIMEOUT) {
    const target = resolveVitestUiUrl(url, getOutput()) ?? url;
    try {
      const response = await fetch(target, { redirect: "manual" });
      await response.body?.cancel();
      if (response.status >= 200 && response.status < 400) {
        return target;
      }
    } catch {
      // The server is still booting.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  return undefined;
}

async function loadProcessLauncher(): Promise<CreateProcessLauncher> {
  const devtoolsRequire = createRequire(require.resolve("@vitejs/devtools/package.json"));
  const kit = (await import(
    pathToFileURL(devtoolsRequire.resolve("@vitejs/devtools-kit/node")).href
  )) as { createProcessLauncher: CreateProcessLauncher };
  return kit.createProcessLauncher;
}

export function vitePlusVitestPanel(): Plugin & {
  devtools: { setup: (ctx: VitestDevToolsContext) => Promise<void> };
} {
  require.resolve("vitest/package.json");
  require.resolve("@vitest/ui/package.json");

  return {
    name: "vite-plus-base:vitest-ui",
    apply: "serve",
    devtools: {
      async setup(ctx) {
        const cwd = ctx.cwd ?? process.cwd();
        const { clientPublicDir } = (await import("@vitejs/devtools-vitest/dirs")) as {
          clientPublicDir: string;
        };
        ctx.views.hostStatic(VITEST_DEVTOOLS_BASE, clientPublicDir);
        const icon = `${VITEST_DEVTOOLS_BASE}favicon.svg`;
        const createProcessLauncher = await loadProcessLauncher();
        let url = "";
        await createProcessLauncher({
          id: "vitest",
          title: "Vitest",
          groupId: "viteplus",
          icon,
          label: "Vitest UI",
          description: "Start the Vitest UI that Vite+ bundles and view it inside DevTools.",
          buttonStart: "Start Vitest UI",
          buttonLoading: "Starting Vitest UI…",
          command: {
            id: "vite-plus-base:vitest:start-ui",
            title: "Start Vitest UI",
            icon,
          },
          session: {
            id: "vitest:ui",
            title: "Vitest UI",
            icon: "ph:terminal-window-duotone",
          },
          process: async ({ root }) => {
            const port = await freePort(PREFERRED_PORT);
            url = `http://localhost:${port}/${VITEST_UI_PATH}`;
            return {
              command: process.execPath,
              args: [
                "--import",
                writeVitestUiRegister(),
                bundledVitestBin(),
                "--ui",
                "--no-open",
                "--watch",
                "--api.port",
                String(port),
              ],
              cwd: root ?? cwd,
              env: childEnv(),
            };
          },
          serve: {
            onReady: async (session) => {
              const ready = await waitForVitestUi(url, () => session.buffer?.join("") ?? "");
              if (!ready) {
                throw new Error(
                  `Vitest UI did not become reachable at ${url} within ${READY_TIMEOUT}ms.`,
                );
              }
              return ready;
            },
          },
        }).devtools.setup(ctx);
      },
    },
  };
}
