/**
 * Scaffold a repository with the real `vp create` → dlx path.
 *
 * pnpm 10+ ships a built-in `minimumReleaseAge` of 1440 minutes, and it is
 * non-strict. `pnpm dlx <pkg>` with no version installs the newest release
 * older than that cutoff. This job publishes tarballs and then immediately
 * dlx-es them, so that default would skip the tarball (or fail with
 * ERR_PNPM_NO_MATURE_MATCHING_VERSION when the local registry has no older
 * copy). The generated repository also writes `minimumReleaseAge: 2880` and
 * `minimumReleaseAgeStrict: true`. `PNPM_CONFIG_MINIMUM_RELEASE_AGE=0`
 * overrides both the built-in default and the generated
 * `pnpm-workspace.yaml`. The create parent directory also has
 * an `.npmrc` whose `registry` points at the local Verdaccio, which is what
 * `vp create` reads when it fetches `@jaykingson/create`. Verdaccio does not
 * proxy `@jaykingson/create`, `@jaykingson/vite-plus-base`, or the in-repo
 * example plugin, so dlx cannot fall back to an older npm release that lacks
 * the `vite-plus-base` bin, and the example plugin is never fetched from npm.
 */
import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

import { DEFAULT_RUNNER } from "../packages/vite-plus-base/template/src/blocks/blockGitHubActionsCI/constants.ts";
import {
  ROOT_CHECK_ALL_SCRIPT,
  ROOT_CHECK_ALL_WITH_PACKAGES_SCRIPT,
} from "../packages/vite-plus-base/template/src/blocks/blockPackageJson/package-json.ts";

const examplePackage = "@example/example-plugin";
const exampleOption = "owner";
const exampleValue = "e2e-owner";
const exampleDirectory = "apps/example-app";

const repoRoot = path.resolve(new URL("..", import.meta.url).pathname);
const registryHost = "127.0.0.1";
const registryPort = 4873;
const registry = `http://${registryHost}:${registryPort}`;
const verdaccioVersion = "6.11.4";

const publishEnv = {
  ...process.env,
  NPM_CONFIG_REGISTRY: registry,
  PNPM_CONFIG_MINIMUM_RELEASE_AGE: "0",
  PNPM_CONFIG_REGISTRY: registry,
};

async function main() {
  const scratch = path.join(tmpdir(), `vite-plus-base-create-e2e-${process.pid}`);
  await rm(scratch, { recursive: true, force: true });
  await mkdir(scratch, { recursive: true });

  const verdaccio = await startVerdaccio(scratch);
  try {
    const token = await registerUser();
    const publishNpmrc = [
      `registry=${registry}`,
      `//${registryHost}:${registryPort}/:_authToken=${token}`,
      "",
    ].join("\n");
    const publishNpmrcPath = path.join(scratch, "publish-npmrc");
    await writeFile(publishNpmrcPath, publishNpmrc);
    const installNpmrc = `registry=${registry}\n`;
    // A fresh store and dlx cache. Republishing the same version must not
    // reuse a tarball pnpm already unpacked for that version.
    const isolatedPnpm = {
      PNPM_CONFIG_CACHE_DIR: path.join(scratch, "pnpm-cache"),
      PNPM_CONFIG_STORE_DIR: path.join(scratch, "pnpm-store"),
    };
    const publishProcessEnv = {
      ...publishEnv,
      ...isolatedPnpm,
      NPM_CONFIG_USERCONFIG: publishNpmrcPath,
    };
    const createEnv = { ...publishEnv, ...isolatedPnpm };

    await run("vp", ["--version"], { cwd: repoRoot });
    await run("vp", ["pack"], { cwd: path.join(repoRoot, "packages/vite-plus-base") });
    await publish(path.join(repoRoot, "packages/create"), publishProcessEnv);
    await publish(path.join(repoRoot, "packages/vite-plus-base"), publishProcessEnv);
    const exampleRoot = await prepareExamplePlugin(scratch);
    await publish(exampleRoot, publishProcessEnv);
    const exampleVersion = await publishedVersion(examplePackage);
    if (!exampleVersion) {
      throw new Error(`local registry is missing ${examplePackage}.`);
    }

    const version = JSON.parse(
      await readFile(path.join(repoRoot, "packages/vite-plus-base/package.json"), "utf8"),
    ) as { version: string };
    const latest = await publishedVersion("@jaykingson/vite-plus-base");
    if (latest !== version.version) {
      throw new Error(
        `local registry latest is ${latest ?? "missing"}, expected ${version.version}.`,
      );
    }

    await scaffoldAndVerify({
      directoryName: "e2e-app",
      env: createEnv,
      npmrc: installNpmrc,
      scratch,
      async afterInstall(project) {
        await assertNoScriptTaskConflict(project);
        await assertRootCheckAll(project, ROOT_CHECK_ALL_SCRIPT);
        await run("vp", ["run", "check-all"], { cwd: project, env: createEnv });
      },
    });
    await scaffoldAndVerify({
      directoryName: "e2e-plugin-app",
      env: createEnv,
      npmrc: installNpmrc,
      scratch,
      templateArgs: [
        "--plugins",
        examplePackage,
        `--example-plugin.${exampleOption}`,
        exampleValue,
      ],
      async verify(project) {
        await assertExamplePlugin(project);
      },
      async afterInstall(project) {
        await assertNoScriptTaskConflict(project);
        await assertRootCheckAll(project, ROOT_CHECK_ALL_SCRIPT);
        const before = releaseAgeExcludeNames(
          await readFile(path.join(project, "pnpm-workspace.yaml"), "utf8"),
        );
        await writePackageCheckAll(project, exampleDirectory);
        await run("vp", ["run", "bingo"], { cwd: project, env: createEnv });
        await readFile(path.join(project, ".dependency-cruiser.cjs"), "utf8");
        const after = releaseAgeExcludeNames(
          await readFile(path.join(project, "pnpm-workspace.yaml"), "utf8"),
        );
        for (const name of before) {
          if (!after.includes(name)) {
            throw new Error(`vp run bingo dropped minimumReleaseAgeExclude entry ${name}.`);
          }
        }
        await assertRootCheckAll(project, ROOT_CHECK_ALL_WITH_PACKAGES_SCRIPT);
        await assertNoScriptTaskConflict(project);
        await run("vp", ["run", "check-all"], { cwd: project, env: createEnv });
      },
    });
  } finally {
    stopProcessGroup(verdaccio);
    await delay(500);
    if (verdaccio.exitCode === null) {
      stopProcessGroup(verdaccio, "SIGKILL");
    }
  }
}

async function startVerdaccio(scratch: string) {
  const storage = path.join(scratch, "storage");
  const configPath = path.join(scratch, "verdaccio.yaml");
  await mkdir(storage, { recursive: true });
  await writeFile(
    configPath,
    [
      `storage: ${storage}`,
      "auth:",
      "  htpasswd:",
      `    file: ${path.join(scratch, "htpasswd")}`,
      "    max_users: 1000",
      "uplinks:",
      "  npmjs:",
      "    url: https://registry.npmjs.org/",
      "packages:",
      '  "@jaykingson/vite-plus-base":',
      "    access: $all",
      "    publish: $authenticated",
      "    unpublish: $authenticated",
      '  "@jaykingson/create":',
      "    access: $all",
      "    publish: $authenticated",
      "    unpublish: $authenticated",
      `  "${examplePackage}":`,
      "    access: $all",
      "    publish: $authenticated",
      "    unpublish: $authenticated",
      "  '**':",
      "    access: $all",
      "    publish: $authenticated",
      "    proxy: npmjs",
      "log:",
      "  type: stdout",
      "  format: pretty",
      "  level: warn",
      "",
    ].join("\n"),
  );

  const child = spawn(
    "vp",
    [
      "dlx",
      `verdaccio@${verdaccioVersion}`,
      "--config",
      configPath,
      "--listen",
      `${registryHost}:${registryPort}`,
    ],
    { cwd: repoRoot, detached: true, stdio: "inherit" },
  );
  child.on("error", (error) => {
    console.error(error);
  });

  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`verdaccio exited before it was ready (code ${child.exitCode}).`);
    }
    try {
      const response = await fetch(`${registry}/-/ping`);
      if (response.ok) {
        return child;
      }
    } catch {
      // The server is still binding its port.
    }
    await delay(250);
  }

  child.kill("SIGTERM");
  throw new Error("verdaccio did not answer /-/ping within 60s.");
}

async function registerUser() {
  const credentials = {
    name: "e2e",
    password: "e2e-e2e-e2e",
    email: "e2e@example.com",
  };
  const response = await fetch(`${registry}/-/user/org.couchdb.user:e2e`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(credentials),
  });
  if (response.status === 409) {
    const login = await fetch(`${registry}/-/user/org.couchdb.user:e2e`, {
      method: "PUT",
      headers: {
        "content-type": "application/json",
        authorization: "Basic " + Buffer.from("e2e:e2e-e2e-e2e").toString("base64"),
      },
      body: JSON.stringify(credentials),
    });
    if (!login.ok) {
      throw new Error(`verdaccio login failed: ${login.status} ${await login.text()}`);
    }
    const body = (await login.json()) as { token?: string };
    if (!body.token) {
      throw new Error("verdaccio login did not return a token.");
    }
    return body.token;
  }
  if (!response.ok) {
    throw new Error(
      `verdaccio user registration failed: ${response.status} ${await response.text()}`,
    );
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) {
    throw new Error("verdaccio user registration did not return a token.");
  }
  return body.token;
}

function stopProcessGroup(child: ReturnType<typeof spawn>, signal: NodeJS.Signals = "SIGTERM") {
  if (child.pid === undefined) {
    return;
  }
  try {
    process.kill(-child.pid, signal);
  } catch {
    child.kill(signal);
  }
}

function publish(directory: string, env: NodeJS.ProcessEnv) {
  // `vp exec` resolves bins from the working directory. The example fixture
  // lives outside this workspace, so publish from the repo and point pnpm at it.
  return run(
    "vp",
    [
      "exec",
      "pnpm",
      "--dir",
      directory,
      "publish",
      "--no-git-checks",
      "--access",
      "public",
      "--ignore-scripts",
      "--registry",
      registry,
    ],
    { cwd: repoRoot, env },
  );
}

async function publishedVersion(name: string) {
  const response = await fetch(`${registry}/${name}`);
  if (!response.ok) {
    throw new Error(`registry responded ${response.status} for ${name}.`);
  }
  const body = (await response.json()) as { "dist-tags"?: { latest?: string } };
  return body["dist-tags"]?.latest;
}

async function prepareExamplePlugin(scratch: string) {
  const sourceRoot = path.join(repoRoot, "packages/vite-plus-base/tests/fixtures/example-plugin");
  const publishRoot = path.join(scratch, "example-plugin");
  await mkdir(publishRoot, { recursive: true });

  const source = await readFile(path.join(sourceRoot, "index.ts"), "utf8");
  const rewritten = source.replaceAll(
    'from "../../../src/plugin.ts"',
    'from "@jaykingson/vite-plus-base"',
  );
  if (rewritten.includes("../src/plugin")) {
    throw new Error("the example fixture still imports the base package source.");
  }
  await writeFile(
    path.join(publishRoot, "index.js"),
    stripTypeScriptTypes(rewritten, { mode: "strip" }),
  );
  await writeFile(
    path.join(publishRoot, "index.d.ts"),
    [
      'import type { VitePlusBasePlugin, VitePlusBasePluginPreset } from "@jaykingson/vite-plus-base";',
      "",
      'declare const plugin: Omit<VitePlusBasePlugin, "preset"> & {',
      "  preset: (options: { readonly owner: string }) => VitePlusBasePluginPreset;",
      "};",
      "export default plugin;",
      "",
    ].join("\n"),
  );

  const manifest = JSON.parse(await readFile(path.join(sourceRoot, "package.json"), "utf8")) as {
    private?: boolean;
    exports?: unknown;
    [key: string]: unknown;
  };
  delete manifest.private;
  manifest.exports = {
    "./vite-plus-base": {
      types: "./index.d.ts",
      default: "./index.js",
    },
  };
  await writeFile(path.join(publishRoot, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return publishRoot;
}

async function assertExamplePlugin(project: string) {
  const packageDirectory = path.join(project, exampleDirectory);
  const notes = await readFile(path.join(packageDirectory, "EXAMPLE.md"), "utf8");
  if (!notes.includes(`Owner: ${exampleValue}`)) {
    throw new Error(
      `${exampleDirectory}/EXAMPLE.md does not contain the ${exampleOption} value ${exampleValue}.`,
    );
  }

  const config = await readFile(path.join(packageDirectory, "vite.config.ts"), "utf8");
  if (!config.includes("defineApplicationConfig")) {
    throw new Error(`${exampleDirectory}/vite.config.ts is not an application config.`);
  }
  if (!config.includes(`${exampleOption}: ${JSON.stringify(exampleValue)}`)) {
    throw new Error(`${exampleDirectory}/vite.config.ts does not pass the ${exampleOption} flag.`);
  }
  if (!config.includes(`from ${JSON.stringify(`${examplePackage}/vite-plus-base`)}`)) {
    throw new Error(`${exampleDirectory}/vite.config.ts does not import ${examplePackage}.`);
  }

  const workspace = await readFile(path.join(project, "pnpm-workspace.yaml"), "utf8");
  const excluded = releaseAgeExcludeNames(workspace);
  for (const name of ["@jaykingson/vite-plus-base", examplePackage]) {
    if (!excluded.includes(name)) {
      throw new Error(`minimumReleaseAgeExclude is missing ${name}.`);
    }
  }

  const renovate = (await readFile(path.join(project, "renovate.json"), "utf8"))
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
  const parsed = JSON.parse(renovate) as {
    packageRules?: Array<{ matchPackageNames?: string[] }>;
  };
  const names = parsed.packageRules?.find((rule) => rule.matchPackageNames)?.matchPackageNames;
  for (const name of ["@jaykingson/vite-plus-base", examplePackage]) {
    if (!names?.includes(name)) {
      throw new Error(`renovate minimumReleaseAge exclude is missing ${name}.`);
    }
  }
}

async function assertRootCheckAll(project: string, expected: string) {
  const manifest = JSON.parse(await readFile(path.join(project, "package.json"), "utf8")) as {
    scripts?: { "check-all"?: string };
  };
  const actual = manifest.scripts?.["check-all"];
  if (actual !== expected) {
    throw new Error(
      `root check-all is ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}.`,
    );
  }
}

async function writePackageCheckAll(project: string, packageDir: string) {
  const manifestPath = path.join(project, packageDir, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as {
    scripts?: Record<string, string>;
  };
  manifest.scripts = { ...manifest.scripts, "check-all": 'node --eval "process.exit(0)"' };
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function releaseAgeExcludeNames(workspace: string): string[] {
  const names: string[] = [];
  let inList = false;
  for (const line of workspace.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("minimumReleaseAgeExclude:")) {
      inList = true;
      continue;
    }
    if (!inList) {
      continue;
    }
    if (trimmed.startsWith("- ")) {
      names.push(trimmed.slice(2).replace(/^['"]|['"]$/g, ""));
      continue;
    }
    if (trimmed.length > 0) {
      break;
    }
  }
  return names;
}

/** Tasks `defineWorkspaceConfig` adds. A package.json script must not reuse one. */
const WORKSPACE_PRESET_TASKS = ["bingo", "check-packages", "devtools"];

async function assertNoScriptTaskConflict(project: string) {
  const conflicts: string[] = [];
  for (const directory of await workspacePackageDirs(project)) {
    const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8")) as {
      scripts?: Record<string, unknown>;
    };
    const scripts = Object.keys(manifest.scripts ?? {});
    let config = "";
    try {
      config = await readFile(path.join(directory, "vite.config.ts"), "utf8");
    } catch {
      config = "";
    }

    const tasks = new Set<string>(literalTaskNames(config));
    if (config.includes("defineWorkspaceConfig")) {
      for (const name of WORKSPACE_PRESET_TASKS) {
        tasks.add(name);
      }
    }

    const relative = path.relative(project, directory) || ".";
    for (const script of scripts) {
      if (tasks.has(script)) {
        conflicts.push(`${relative}: ${script}`);
      }
    }
  }

  if (conflicts.length > 0) {
    throw new Error(`script/task name conflict: ${conflicts.join(", ")}`);
  }
}

function literalTaskNames(config: string): string[] {
  const match = /tasks\s*:\s*\{([^}]*)\}/.exec(config);
  if (!match) {
    return [];
  }

  return [...match[1].matchAll(/["']?([A-Za-z0-9_-]+)["']?\s*:/g)].map((entry) => entry[1]);
}

async function workspacePackageDirs(project: string): Promise<string[]> {
  const dirs = [project];
  const workspace = await readFile(path.join(project, "pnpm-workspace.yaml"), "utf8");
  let inPackages = false;
  for (const line of workspace.split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "packages:") {
      inPackages = true;
      continue;
    }
    if (!inPackages) {
      continue;
    }
    if (!trimmed.startsWith("- ")) {
      if (trimmed.length > 0 && !line.startsWith(" ") && !line.startsWith("\t")) {
        break;
      }
      continue;
    }

    const glob = trimmed.slice(2).replace(/^['"]|['"]$/g, "");
    if (!glob.endsWith("/*")) {
      dirs.push(path.join(project, glob));
      continue;
    }

    const parent = path.join(project, glob.slice(0, -2));
    let entries;
    try {
      entries = await readdir(parent, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      dirs.push(path.join(parent, entry.name));
    }
  }

  return dirs;
}

async function scaffoldAndVerify(options: {
  directoryName: string;
  env: NodeJS.ProcessEnv;
  npmrc: string;
  scratch: string;
  templateArgs?: readonly string[];
  verify?: (project: string) => Promise<void>;
  afterInstall?: (project: string) => Promise<void>;
}) {
  const parent = path.join(options.scratch, `${options.directoryName}-parent`);
  await mkdir(parent, { recursive: true });
  await writeFile(path.join(parent, ".npmrc"), options.npmrc);

  await run(
    "vp",
    [
      "create",
      "@jaykingson:monorepo",
      "--package-manager",
      "pnpm",
      "--no-interactive",
      "--",
      "--directory",
      options.directoryName,
      ...(options.templateArgs ?? []),
    ],
    { cwd: parent, env: options.env },
  );

  const project = path.join(parent, options.directoryName);
  if (options.verify) {
    await options.verify(project);
  }
  await run("vp", ["install"], { cwd: project, env: options.env });
  if (options.afterInstall) {
    await options.afterInstall(project);
  }
  await run("vp", ["check"], { cwd: project, env: options.env });
  await run("vp", ["test"], { cwd: project, env: options.env });

  const workflow = await readFile(path.join(project, ".github/workflows/ci.yaml"), "utf8");
  if (!workflow.includes(`runs-on: ${DEFAULT_RUNNER}`)) {
    throw new Error("the template bin did not write .github/workflows/ci.yaml.");
  }
}

function run(
  command: string,
  args: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv },
): Promise<void> {
  console.log(`\n> ${command} ${args.join(" ")}\n  (cwd ${options.cwd})`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: "inherit",
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${command} ${args.join(" ")} failed with exit code ${code ?? "none"}.`));
    });
  });
}

await main();
