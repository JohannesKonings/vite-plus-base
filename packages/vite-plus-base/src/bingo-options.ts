import type { BingoConfig, PackageBingoConfig } from "./workspace-config.ts";

/** Non-enumerable slot so Vite never sees `bingo` on the config object. */
export const bingoOptions: unique symbol = Symbol.for("@jaykingson/vite-plus-base/bingo");

export type StashedBingo = BingoConfig | PackageBingoConfig;

export function stashBingo<T>(config: T, bingo: StashedBingo | undefined): T {
  if (!bingo) {
    return config;
  }

  if (typeof config === "function") {
    return ((...args: unknown[]) => {
      const resolved = (config as (...inner: unknown[]) => unknown)(...args);
      return resolved instanceof Promise
        ? resolved.then((value) => stashBingo(value, bingo))
        : stashBingo(resolved, bingo);
    }) as T;
  }

  if (config && typeof config === "object") {
    Object.defineProperty(config, bingoOptions, {
      configurable: true,
      enumerable: false,
      value: bingo,
      writable: false,
    });
  }

  return config;
}

export function readStashedBingo(config: object): StashedBingo | undefined {
  const bingo = (config as { [bingoOptions]?: StashedBingo })[bingoOptions];
  return bingo;
}
