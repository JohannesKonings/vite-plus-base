import type { ReadStream, WriteStream } from "node:tty";
import { createInterface } from "node:readline/promises";

import type { CreatePluginChoice } from "./create-manifest.ts";

export type SelectionState = {
  index: number;
  selected: ReadonlySet<number>;
};

export type SelectionUpdate =
  | { cancelled: false; done: false; index: number; selected: ReadonlySet<number> }
  | { cancelled: boolean; done: true; indexes: number[] };

export function reducePluginSelection(
  state: SelectionState,
  key: string,
  count: number,
): SelectionUpdate {
  if (count === 0 || key === "\u0003") {
    return { cancelled: key === "\u0003", done: true, indexes: [] };
  }

  if (key === "\r" || key === "\n") {
    return {
      cancelled: false,
      done: true,
      indexes: [...state.selected].sort((left, right) => left - right),
    };
  }

  if (key === "\u001b[A" || key === "k") {
    return {
      cancelled: false,
      done: false,
      index: (state.index - 1 + count) % count,
      selected: state.selected,
    };
  }

  if (key === "\u001b[B" || key === "j") {
    return {
      cancelled: false,
      done: false,
      index: (state.index + 1) % count,
      selected: state.selected,
    };
  }

  if (key === " ") {
    const selected = new Set(state.selected);
    if (selected.has(state.index)) {
      selected.delete(state.index);
    } else {
      selected.add(state.index);
    }
    return { cancelled: false, done: false, index: state.index, selected };
  }

  if (key === "a") {
    const allSelected = state.selected.size === count;
    const selected = allSelected
      ? new Set<number>()
      : new Set(Array.from({ length: count }, (_, index) => index));
    return { cancelled: false, done: false, index: state.index, selected };
  }

  return { cancelled: false, done: false, index: state.index, selected: state.selected };
}

export async function selectPluginPackageNames(options: {
  ask?: (choices: readonly CreatePluginChoice[]) => Promise<readonly string[]>;
  askFreeText?: () => Promise<string>;
  choices: readonly CreatePluginChoice[];
  explicit: boolean;
  packageNames?: readonly string[];
  tty: boolean;
}): Promise<string[]> {
  if (options.explicit) {
    return [...new Set(options.packageNames ?? [])];
  }

  if (!options.tty) {
    return [];
  }

  if (options.choices.length === 0) {
    const askFreeText = options.askFreeText ?? promptForPluginPackages;
    return parsePackageNames(await askFreeText());
  }

  const ask =
    options.ask ??
    ((choices: readonly CreatePluginChoice[]) =>
      promptForPluginPackagesFromChoices(
        choices,
        process.stdin as ReadStream,
        process.stdout as WriteStream,
      ));
  return [...new Set(await ask(options.choices))];
}

export function parsePackageNames(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name.length > 0),
    ),
  ];
}

export function pluginSelectionHelp(): string {
  return [
    "Plugins:",
    "  --plugins <package>[,<package>...]  npm package names. Each must export <package>/vite-plus-base",
    "  --no-plugins                         Select none",
    "  --<plugin-id>.<option> <value>       Create-time option. Repeat for each option.",
    "                                       Example: --example-toolbox.owner ada",
    "  A terminal with no flag opens a multiselect of createConfig.plugins from",
    "  @jaykingson/create. An empty catalog asks for package names instead.",
    "  Any other run selects none.",
  ].join("\n");
}

export async function promptForPluginPackages(): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    return "";
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await rl.question("Plugin packages (comma-separated npm names, blank for none): ");
  } finally {
    rl.close();
  }
}

export async function promptForPluginPackagesFromChoices(
  choices: readonly CreatePluginChoice[],
  stdin: ReadStream,
  stdout: WriteStream,
): Promise<string[]> {
  if (choices.length === 0 || !stdin.isTTY || !stdout.isTTY) {
    return [];
  }

  let state: SelectionState = { index: 0, selected: new Set() };
  const render = (stateToDraw: SelectionState) => {
    const lines = [
      "Select plugins (space toggles, enter confirms):",
      ...choices.map((choice, index) => {
        const marker = index === stateToDraw.index ? ">" : " ";
        const checked = stateToDraw.selected.has(index) ? "x" : " ";
        return `${marker} [${checked}] ${choice.name}  ${choice.description}`;
      }),
    ];
    stdout.write(`${lines.join("\n")}\n`);
    return lines.length;
  };

  let drawn = render(state);
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
    };

    const onData = (chunk: Buffer | string) => {
      const key = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      const next = reducePluginSelection(state, key, choices.length);
      if (next.done) {
        stdout.write("\n");
        cleanup();
        if (next.cancelled) {
          reject(new Error("Plugin selection cancelled."));
          return;
        }
        resolve(next.indexes.map((index) => choices[index]?.name ?? "").filter(Boolean));
        return;
      }

      stdout.write(`\u001b[${drawn}A\u001b[J`);
      state = { index: next.index, selected: next.selected };
      drawn = render(state);
    };

    stdin.on("data", onData);
  });
}
