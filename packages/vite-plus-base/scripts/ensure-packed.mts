import { spawnSync } from "node:child_process";

// `vp pack` can run this package's prepare script. The flag stops that loop.
if (process.env.VITE_PLUS_BASE_PACKING === "1") {
  process.exit(0);
}

const result = spawnSync("vp", ["pack"], {
  stdio: "inherit",
  env: { ...process.env, VITE_PLUS_BASE_PACKING: "1" },
});

process.exit(result.status ?? 1);
