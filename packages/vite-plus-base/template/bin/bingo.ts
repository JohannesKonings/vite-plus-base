#!/usr/bin/env node

import { runBingoTransition } from "../src/runCli.ts";

try {
  await runBingoTransition();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
