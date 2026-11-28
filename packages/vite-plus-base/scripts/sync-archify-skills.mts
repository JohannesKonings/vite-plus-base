import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ARCHIFY_SOURCE } from "../template/src/blocks/blockArchify/archifySource.ts";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(scriptDirectory, "..");
const vendoredDirectory = path.join(packageRoot, "template/src/blocks/blockArchify/vendored");
const SKILL_DIRECTORIES = ["archify", "archify-pr"] as const;

const BUILD_ONLY_FILES = new Set([
  "archify/scripts/generate-brand-marks.mjs",
  "archify/scripts/generate-validators.mjs",
]);

function toPosix(relativePath: string) {
  return relativePath.split(path.sep).join("/");
}

/**
 * Keep the two skills runnable. Drop tests, screenshots, build-only generators,
 * and the Pyright sources used only to rebuild the bundled parser.
 * Skill-local `archify/examples/` stays: SKILL.md sends the agent there.
 * The repository's top-level examples, docs site, and benchmarks are never copied.
 */
function excludeArchifyPath(relativePath: string) {
  const normalized = toPosix(relativePath);
  const parts = normalized.split("/");

  if (parts.some((part) => part === "test" || part === "tests" || part === "__tests__")) {
    return true;
  }

  if (/\.(?:test|spec)\.mjs$/.test(normalized)) {
    return true;
  }

  if (normalized.endsWith("/package-lock.json") || normalized.endsWith("package-lock.json")) {
    return true;
  }

  if (normalized.endsWith(".gitignore") || normalized.endsWith(".gitattributes")) {
    return true;
  }

  if (/\.(?:png|jpe?g|gif|webp|mp4|webm|ico)$/i.test(normalized)) {
    return true;
  }

  if (BUILD_ONLY_FILES.has(normalized)) {
    return true;
  }

  if (normalized.startsWith("archify/modules/code-analysis/scripts/")) {
    return true;
  }

  if (normalized.startsWith("archify/modules/code-analysis/extract/py/upstream/")) {
    const baseName = path.posix.basename(normalized);
    return baseName !== "LICENSE.txt" && baseName !== "UPSTREAM.json";
  }

  if (/^archify\/modules\/code-analysis\/extract\/py\/.+\.ts$/.test(normalized)) {
    return true;
  }

  if (normalized === "archify/modules/code-analysis/extract/py/tsconfig.json") {
    return true;
  }

  return false;
}

function runGit(args: string[], cwd: string) {
  execFileSync("git", args, { cwd, stdio: "inherit" });
}

function walkFiles(directory: string, prefix = ""): string[] {
  const paths: string[] = [];

  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    const absolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      paths.push(...walkFiles(absolutePath, relativePath));
      continue;
    }

    paths.push(relativePath);
  }

  return paths;
}

function copySkill(sourceRoot: string, skillName: string, manifest: string[]) {
  const sourceDirectory = path.join(sourceRoot, skillName);

  for (const relativePath of walkFiles(sourceDirectory)) {
    const skillRelativePath = `${skillName}/${relativePath}`;
    if (excludeArchifyPath(skillRelativePath)) {
      continue;
    }

    const sourcePath = path.join(sourceDirectory, relativePath);
    const bytes = fs.readFileSync(sourcePath);
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      throw new Error(`Refusing to vendor non-UTF-8 file ${skillRelativePath}`);
    }

    const targetPath = path.join(vendoredDirectory, skillName, relativePath);
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, bytes);
    manifest.push(skillRelativePath.split(path.sep).join("/"));
  }
}

function main() {
  const temporaryDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "archify-sync-"));

  try {
    runGit(
      [
        "clone",
        "--depth",
        "1",
        "--branch",
        ARCHIFY_SOURCE.tag,
        ARCHIFY_SOURCE.repository,
        temporaryDirectory,
      ],
      packageRoot,
    );

    const sha = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: temporaryDirectory,
      encoding: "utf8",
    }).trim();

    if (sha !== ARCHIFY_SOURCE.sha) {
      throw new Error(
        `Archify ${ARCHIFY_SOURCE.tag} resolved to ${sha}, expected ${ARCHIFY_SOURCE.sha}`,
      );
    }

    fs.rmSync(vendoredDirectory, { recursive: true, force: true });
    fs.mkdirSync(vendoredDirectory, { recursive: true });

    const manifest: string[] = [];
    for (const skillName of SKILL_DIRECTORIES) {
      copySkill(temporaryDirectory, skillName, manifest);
    }

    manifest.sort();
    fs.writeFileSync(
      path.join(vendoredDirectory, "manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );

    let bytes = 0;
    for (const relativePath of manifest) {
      bytes += fs.statSync(path.join(vendoredDirectory, relativePath)).size;
    }
    bytes += fs.statSync(path.join(vendoredDirectory, "manifest.json")).size;

    console.log(
      `Vendored ${manifest.length} Archify files (${bytes} bytes) from ${ARCHIFY_SOURCE.tag} ${sha}`,
    );
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

main();
