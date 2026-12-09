#!/usr/bin/env node

import { reportWorkspacePackages } from "../src/registry/check-workspace.ts";

const ok = await reportWorkspacePackages(process.cwd());
if (!ok) {
  process.exitCode = 1;
}
