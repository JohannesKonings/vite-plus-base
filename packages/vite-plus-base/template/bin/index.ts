#!/usr/bin/env node

import { runVitePlusBaseTemplate } from "../run.ts";

process.exitCode = await runVitePlusBaseTemplate();
