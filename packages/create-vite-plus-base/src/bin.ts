#!/usr/bin/env node

import { runVitePlusBaseTemplate } from "../../vite-plus-base/template/run.ts";

process.exitCode = await runVitePlusBaseTemplate();
