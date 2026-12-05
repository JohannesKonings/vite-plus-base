#!/usr/bin/env node

import { runVitePlusBaseTransition } from "../run.ts";

process.exitCode = await runVitePlusBaseTransition();
