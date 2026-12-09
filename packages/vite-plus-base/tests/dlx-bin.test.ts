import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

const packageRoot = path.resolve(new URL("..", import.meta.url).pathname);

describe("dlx bin", () => {
  it("packs the unscoped package name as the template bin", () => {
    const manifest = JSON.parse(readFileSync(path.join(packageRoot, "package.json"), "utf8")) as {
      name: string;
      bin?: Record<string, string>;
    };
    const unscoped = manifest.name.slice(manifest.name.lastIndexOf("/") + 1);

    expect(unscoped).toBe("vite-plus-base");
    expect(manifest.bin?.[unscoped]).toBe("./dist/template/bin/index.mjs");
    expect(manifest.bin?.["vite-plus-base-bingo"]).toBe("./dist/template/bin/bingo.mjs");
    expect(manifest.bin?.["vite-plus-base-check-packages"]).toBe(
      "./dist/template/bin/check-packages.mjs",
    );

    execFileSync("vp", ["pack"], { cwd: packageRoot, stdio: "inherit" });

    const packDir = mkdtempSync(path.join(tmpdir(), "vite-plus-base-bin-"));
    try {
      execFileSync("vp", ["exec", "pnpm", "pack", "--pack-destination", packDir], {
        cwd: packageRoot,
        stdio: "pipe",
      });
      const tarballName = readdirSync(packDir).find((name) => name.endsWith(".tgz"));
      if (!tarballName) {
        throw new Error("pnpm pack did not write a tarball");
      }

      const tarball = path.join(packDir, tarballName);
      const entries = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
        .split("\n")
        .filter((entry) => entry.length > 0);
      const packed = JSON.parse(
        execFileSync("tar", ["-xOf", tarball, "package/package.json"], { encoding: "utf8" }),
      ) as { bin?: Record<string, string> };
      const templateBin = packed.bin?.[unscoped];
      if (templateBin === undefined) {
        throw new Error(`packed bin is missing ${unscoped}`);
      }

      expect(templateBin).toBe("./dist/template/bin/index.mjs");
      expect(packed.bin?.["vite-plus-base-bingo"]).toBe("./dist/template/bin/bingo.mjs");
      expect(packed.bin?.["vite-plus-base-check-packages"]).toBe(
        "./dist/template/bin/check-packages.mjs",
      );
      expect(entries).toContain(`package/${templateBin.slice(2)}`);
      expect(entries).toContain("package/dist/template/bin/bingo.mjs");
      expect(entries).toContain("package/dist/template/bin/check-packages.mjs");
    } finally {
      rmSync(packDir, { recursive: true, force: true });
    }
  }, 120_000);
});
