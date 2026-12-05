#!/usr/bin/env node

import { runTemplateBin } from "../src/runCli.ts";

try {
  process.exitCode = await runTemplateBin();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
