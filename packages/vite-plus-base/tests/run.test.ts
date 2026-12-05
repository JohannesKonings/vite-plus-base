import { describe, expect, it } from "vite-plus/test";

import { readInvocation } from "../template/run.ts";

describe("vite-plus-base template runner", () => {
  it("defaults to setup mode", () => {
    expect(readInvocation([])).toMatchObject({
      directory: ".",
      mode: "setup",
      skipRequests: true,
    });
  });

  it("reads transition mode and a directory", () => {
    expect(readInvocation(["--mode", "transition", "--directory", "packages/web"])).toMatchObject({
      directory: "packages/web",
      mode: "transition",
    });
  });

  it("rejects an unknown mode", () => {
    expect(() => readInvocation(["--mode", "fork"])).toThrow(/Invalid --mode "fork"/);
  });
});
