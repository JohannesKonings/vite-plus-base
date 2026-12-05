import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

describe("@jaykingson/create-vite-plus-base", () => {
  it("publishes a compiled bin that depends on the vite-plus-base template and bingo", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as {
      bin?: Record<string, string>;
      dependencies?: Record<string, string>;
      version?: string;
    };

    expect(manifest.version).toBe("0.0.1");
    expect(manifest.bin?.["create-vite-plus-base"]).toBe("./dist/bin.mjs");
    expect(manifest.dependencies?.["@jaykingson/vite-plus-base"]).toBe("workspace:*");
    expect(manifest.dependencies?.bingo).toBe("catalog:");
  });
});
