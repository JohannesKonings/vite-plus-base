import { readFileSync } from "node:fs";

import { describe, expect, it } from "vite-plus/test";

import { getPackageDependency, getPackageDependencies } from "../template/src/data/packageData.ts";

function catalogVersion(name: string) {
  const yaml = readFileSync(new URL("../../../pnpm-workspace.yaml", import.meta.url), "utf8");
  const match = yaml.match(new RegExp(`^  (?:"${name}"|${name}):\\s*(\\S+)\\s*$`, "m"));
  if (!match?.[1]) {
    throw new Error(`missing catalog entry ${name}`);
  }

  return match[1].replace(/^["']|["']$/g, "");
}

describe("getPackageDependencies", () => {
  it("copies tsrs versions from the template package catalog", () => {
    const tsrs = catalogVersion("tsrs");

    expect(getPackageDependencies("tsrs", "@types/node")).toEqual({
      tsrs,
      "@types/node": catalogVersion("@types/node"),
    });
    expect(getPackageDependency("tsrs")).toBe(tsrs);
  });

  it("peers the catalog tsrs version and keeps it in devDependencies", () => {
    const manifest = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    };

    expect(manifest.peerDependencies?.tsrs).toBe(getPackageDependency("tsrs"));
    expect(manifest.devDependencies?.tsrs).toBe("catalog:");
    expect(manifest.dependencies?.tsrs).toBeUndefined();
  });

  it("throws when the package does not depend on the requested name", () => {
    expect(() => getPackageDependency("not-a-dependency")).toThrow(
      "'not-a-dependency' is neither in package.json's dependencies nor its devDependencies.",
    );
  });
});
