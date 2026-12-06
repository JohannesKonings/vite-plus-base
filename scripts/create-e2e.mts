/**
 * Scaffold a repository with the real `vp create` → dlx path.
 *
 * pnpm 10+ ships a built-in `minimumReleaseAge` of 1440 minutes, and it is
 * non-strict. `pnpm dlx <pkg>` with no version installs the newest release
 * older than that cutoff. This job publishes tarballs and then immediately
 * dlx-es them, so that default would skip the tarball (or fail with
 * ERR_PNPM_NO_MATURE_MATCHING_VERSION when the local registry has no older
 * copy). The generated repository also writes `minimumReleaseAge: 2880` and
 * `minimumReleaseAgeStrict: true`, which rejects a just-published
 * `@jaykingson/cdk-toolbox` even when `@jaykingson/vite-plus-base` is listed
 * in `minimumReleaseAgeExclude`.
 *
 * `PNPM_CONFIG_MINIMUM_RELEASE_AGE=0` overrides both the built-in default and
 * the generated `pnpm-workspace.yaml`. The create parent directory also has
 * an `.npmrc` whose `registry` points at the local Verdaccio, which is what
 * `vp create` reads when it fetches `@jaykingson/create`. Verdaccio does not
 * proxy `@jaykingson/create` or `@jaykingson/vite-plus-base`, so dlx cannot
 * fall back to an older npm release that lacks the `vite-plus-base` bin.
 */
import { spawn } from "node:child_process";
import { glob, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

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
      plugins: false,
      scratch,
      version: version.version,
    });
    await scaffoldAndVerify({
      directoryName: "e2e-app",
      env: createEnv,
      npmrc: installNpmrc,
      plugins: true,
      scratch,
      version: version.version,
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

function publish(cwd: string, env: NodeJS.ProcessEnv) {
  return run(
    "vp",
    [
      "exec",
      "pnpm",
      "publish",
      "--no-git-checks",
      "--access",
      "public",
      "--ignore-scripts",
      "--registry",
      registry,
    ],
    { cwd, env },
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

async function scaffoldAndVerify(options: {
  directoryName: string;
  env: NodeJS.ProcessEnv;
  npmrc: string;
  plugins: boolean;
  scratch: string;
  version: string;
}) {
  const parent = path.join(options.scratch, options.plugins ? "with-plugins" : "plain");
  await mkdir(parent, { recursive: true });
  await writeFile(path.join(parent, ".npmrc"), options.npmrc);

  const templateArgs = ["--directory", options.directoryName];
  if (options.plugins) {
    templateArgs.push("--plugins", "cdk-toolbox");
  }

  await run(
    "vp",
    [
      "create",
      "@jaykingson:monorepo",
      "--package-manager",
      "pnpm",
      "--no-interactive",
      "--",
      ...templateArgs,
    ],
    { cwd: parent, env: options.env },
  );

  const project = path.join(parent, options.directoryName);
  await run("vp", ["install"], { cwd: project, env: options.env });
  await run("vp", ["check"], { cwd: project, env: options.env });
  await run("vp", ["test"], { cwd: project, env: options.env });

  const workflow = await readFile(path.join(project, ".github/workflows/ci.yaml"), "utf8");
  if (!workflow.includes("runs-on: ubuntu-24.04")) {
    throw new Error("the template bin did not write .github/workflows/ci.yaml.");
  }

  if (!options.plugins) {
    return;
  }

  const appConfig = await readFile(path.join(project, "apps/cdk-toolbox/vite.config.ts"), "utf8");
  if (!appConfig.includes("cdkToolbox()")) {
    throw new Error("apps/cdk-toolbox/vite.config.ts does not call cdkToolbox().");
  }

  const matches = await Array.fromAsync(
    glob(
      "node_modules/.pnpm/@jaykingson+vite-plus-base@*/node_modules/@jaykingson/vite-plus-base/package.json",
      { cwd: project },
    ),
  );
  const manifestPath = matches[0];
  if (!manifestPath) {
    throw new Error("the scaffold did not install @jaykingson/vite-plus-base.");
  }
  const installed = JSON.parse(await readFile(path.join(project, manifestPath), "utf8")) as {
    version: string;
    bin?: Record<string, string>;
  };
  if (installed.version !== options.version) {
    throw new Error(
      `the scaffold depends on @jaykingson/vite-plus-base@${installed.version}, expected ${options.version}.`,
    );
  }
  if (installed.bin?.["vite-plus-base"] !== "./dist/template/bin/index.mjs") {
    throw new Error(
      `installed bin is ${JSON.stringify(installed.bin)}, expected vite-plus-base to be the template entry.`,
    );
  }

  const preset = await readFile(
    path.join(project, path.dirname(manifestPath), "dist/index.mjs"),
    "utf8",
  );
  if (!preset.includes('command: ["vp exec vite-plus-base-bingo", "vp check --fix"]')) {
    throw new Error("the installed workspace preset does not register vite-plus-base-bingo.");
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
