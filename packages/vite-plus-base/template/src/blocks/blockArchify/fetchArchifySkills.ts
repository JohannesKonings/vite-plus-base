import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { inflateRawSync } from "node:zlib";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

import { ARCHIFY_PR_FILE_SHA256, ARCHIFY_SOURCE } from "./archifySource.ts";

const require = createRequire(import.meta.url);

const DOWNLOAD_SCRIPT = `
import { writeFileSync } from "node:fs";
const url = process.argv[1];
const destination = process.argv[2];
const response = await fetch(url);
if (!response.ok) {
  throw new Error(response.status + " " + url);
}
writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
`;

interface NestedFiles {
  [key: string]: string | NestedFiles;
}

function sha256(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex");
}

function cacheDirectory() {
  const base = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
  return path.join(base, "vite-plus-base", "archify");
}

function downloadToFile(url: string, destination: string) {
  try {
    execFileSync(
      process.execPath,
      ["--input-type=module", "--eval", DOWNLOAD_SCRIPT, url, destination],
      { stdio: ["ignore", "ignore", "pipe"] },
    );
  } catch (error) {
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? Buffer.from(error.stderr as Uint8Array)
            .toString("utf8")
            .trim()
        : "";
    throw new Error(`Archify download failed for ${url}${stderr ? `: ${stderr}` : ""}`);
  }
}

function readVerifiedDownload(url: string, expectedSha256: string) {
  const target = path.join(cacheDirectory(), expectedSha256);
  if (fs.existsSync(target)) {
    const cached = fs.readFileSync(target);
    if (sha256(cached) === expectedSha256) {
      return cached;
    }
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  const partial = `${target}.partial`;
  downloadToFile(url, partial);
  const bytes = fs.readFileSync(partial);
  const actual = sha256(bytes);
  if (actual !== expectedSha256) {
    fs.rmSync(partial, { force: true });
    throw new Error(
      `Archify checksum mismatch for ${url}: expected ${expectedSha256}, got ${actual}`,
    );
  }

  fs.renameSync(partial, target);
  return bytes;
}

function readZipEntries(archive: Buffer) {
  const entries = new Map<string, Buffer>();
  let offset = 0;

  while (offset + 30 <= archive.length) {
    const signature = archive.readUInt32LE(offset);
    if (signature !== 0x04034b50) {
      break;
    }

    const method = archive.readUInt16LE(offset + 8);
    const compressedSize = archive.readUInt32LE(offset + 18);
    const uncompressedSize = archive.readUInt32LE(offset + 22);
    const nameLength = archive.readUInt16LE(offset + 26);
    const extraLength = archive.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = archive.subarray(nameStart, nameStart + nameLength).toString("utf8");
    const dataStart = nameStart + nameLength + extraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > archive.length) {
      throw new Error(`Archify zip entry ${name} overruns the archive`);
    }

    const compressed = archive.subarray(dataStart, dataEnd);
    offset = dataEnd;

    if (name.endsWith("/")) {
      continue;
    }

    const bytes =
      method === 0 ? Buffer.from(compressed) : method === 8 ? inflateRawSync(compressed) : null;
    if (!bytes) {
      throw new Error(`Archify zip entry ${name} uses unsupported compression ${method}`);
    }
    if (bytes.length !== uncompressedSize) {
      throw new Error(
        `Archify zip entry ${name} inflated to ${bytes.length} bytes, expected ${uncompressedSize}`,
      );
    }

    entries.set(name, bytes);
  }

  return entries;
}

function readManifest() {
  const packageRoot = path.dirname(require.resolve("@jaykingson/vite-plus-base/package.json"));
  const manifestPath = path.join(packageRoot, "template/src/blocks/blockArchify/manifest.json");
  return JSON.parse(fs.readFileSync(manifestPath, "utf8")) as string[];
}

function decodeSkillFile(relativePath: string, bytes: Buffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`Archify file ${relativePath} is not UTF-8`);
  }
}

function setNestedFile(tree: NestedFiles, segments: string[], content: string) {
  let current: NestedFiles = tree;

  for (let index = 0; index < segments.length - 1; index++) {
    const segment = segments[index];
    const next = current[segment];
    if (!next || typeof next === "string") {
      current[segment] = {};
    }
    current = current[segment] as NestedFiles;
  }

  current[segments.at(-1)!] = content;
}

function archifyPrUrl(relativePath: string) {
  return `https://raw.githubusercontent.com/tt-a1i/archify/${ARCHIFY_SOURCE.sha}/${relativePath}`;
}

export function archifySkillFiles() {
  const manifest = readManifest();
  const release = readVerifiedDownload(ARCHIFY_SOURCE.releaseUrl, ARCHIFY_SOURCE.releaseSha256);
  const zipped = readZipEntries(release);
  const skills: NestedFiles = {};

  for (const relativePath of manifest) {
    const zippedBytes = zipped.get(relativePath);
    const prSha256 = ARCHIFY_PR_FILE_SHA256[relativePath as keyof typeof ARCHIFY_PR_FILE_SHA256];
    const bytes = zippedBytes
      ? zippedBytes
      : prSha256
        ? readVerifiedDownload(archifyPrUrl(relativePath), prSha256)
        : undefined;

    if (!bytes) {
      throw new Error(`Archify manifest path ${relativePath} is not in the v3.3.2 release`);
    }

    setNestedFile(skills, relativePath.split("/"), decodeSkillFile(relativePath, bytes));
  }

  return {
    ".agents": {
      skills,
    },
  };
}
