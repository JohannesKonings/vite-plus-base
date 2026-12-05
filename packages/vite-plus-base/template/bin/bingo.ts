#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { runBingo } from "../src/plugins/run-bingo.ts";

const require = createRequire(import.meta.url);

const templatePackageData = JSON.parse(
  await readFile(require.resolve("@jaykingson/vite-plus-base/package.json"), "utf8"),
) as { name: string; version: string };

console.log(
  `Running ${templatePackageData.name}@${templatePackageData.version} in transition mode`,
);

try {
  await runBingo(process.cwd());
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
