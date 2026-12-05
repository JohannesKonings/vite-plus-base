import { describe, expect, it } from "vite-plus/test";

import { applyCatalogPins } from "../template/src/blocks/blockPackageJson/pnpm-workspace.ts";

const pin = {
  catalog: "default",
  create: true,
  name: "tsrs",
  version: "7.1.0-beta.tsrs2",
};

describe("applyCatalogPins", () => {
  it("leaves a matching catalog entry untouched", () => {
    const yaml = "catalog:\n  tsrs: 7.1.0-beta.tsrs2\n  vite: 1.0.0\n";

    expect(applyCatalogPins(yaml, [pin])).toBe(yaml);
  });

  it("replaces a stale default catalog entry and keeps surrounding lines", () => {
    const yaml = 'catalog:\n  "tsrs": "7.1.0-beta.tsrs1" # compiler\n  vite: 1.0.0\n';

    expect(applyCatalogPins(yaml, [pin])).toBe(
      'catalog:\n  "tsrs": "7.1.0-beta.tsrs2" # compiler\n  vite: 1.0.0\n',
    );
  });

  it("appends tsrs to an existing catalog", () => {
    const yaml = "packages:\n  - packages/*\n\ncatalog:\n  vite: 1.0.0\n";

    expect(applyCatalogPins(yaml, [pin])).toBe(
      "packages:\n  - packages/*\n\ncatalog:\n  vite: 1.0.0\n  tsrs: 7.1.0-beta.tsrs2\n",
    );
  });

  it("creates a catalog section when the pin asks for one", () => {
    const yaml = "packages:\n  - packages/*\n";

    expect(applyCatalogPins(yaml, [pin])).toBe(
      "packages:\n  - packages/*\ncatalog:\n  tsrs: 7.1.0-beta.tsrs2\n",
    );
  });

  it("does not create a catalog when create is false", () => {
    const yaml = "packages:\n  - packages/*\n";

    expect(applyCatalogPins(yaml, [{ ...pin, create: false }])).toBe(yaml);
  });

  it("updates an existing entry when create is false", () => {
    const yaml = "catalog:\n  tsrs: 7.1.0-beta.tsrs1\n";

    expect(applyCatalogPins(yaml, [{ ...pin, create: false }])).toBe(
      "catalog:\n  tsrs: 7.1.0-beta.tsrs2\n",
    );
  });

  it("writes a named catalog entry", () => {
    const yaml = "catalogs:\n  tooling:\n    vite: 1.0.0\n";

    expect(
      applyCatalogPins(yaml, [
        { catalog: "tooling", create: true, name: "tsrs", version: "7.1.0-beta.tsrs2" },
      ]),
    ).toBe("catalogs:\n  tooling:\n    vite: 1.0.0\n    tsrs: 7.1.0-beta.tsrs2\n");
  });
});
