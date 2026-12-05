import type { ReadStream, WriteStream } from "node:tty";

import {
  CREATE_PLUGINS,
  formatKnownPlugins,
  resolvePluginIds,
  type CreatePlugin,
} from "./create-plugins.ts";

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

export async function selectSetupPlugins(options: {
  ask?: (plugins: readonly CreatePlugin[]) => Promise<readonly string[]>;
  explicit: boolean;
  ids?: readonly string[];
  known?: readonly CreatePlugin[];
  tty: boolean;
}): Promise<CreatePlugin[]> {
  const known = options.known ?? CREATE_PLUGINS;

  if (options.explicit) {
    return resolvePluginIds(options.ids ?? [], known);
  }

  if (!options.tty) {
    return [];
  }

  const ask =
    options.ask ??
    ((plugins: readonly CreatePlugin[]) =>
      promptForPluginIds(plugins, process.stdin as ReadStream, process.stdout as WriteStream));
  return resolvePluginIds(await ask(known), known);
}

export function pluginSelectionHelp(known: readonly CreatePlugin[] = CREATE_PLUGINS): string {
  return [
    "Plugins:",
    "  --plugins <id>[,<id>...]  Select known plugins and skip the prompt",
    "  --no-plugins              Select none",
    "  A terminal with no flag opens a multiselect. Any other run selects none.",
    formatKnownPlugins(known),
  ].join("\n");
}

export async function promptForPluginIds(
  plugins: readonly CreatePlugin[],
  stdin: ReadStream,
  stdout: WriteStream,
): Promise<string[]> {
  if (plugins.length === 0 || !stdin.isTTY || !stdout.isTTY) {
    return [];
  }

  let state: SelectionState = { index: 0, selected: new Set() };
  const render = (stateToDraw: SelectionState) => {
    const lines = [
      "Select plugins (space toggles, enter confirms):",
      ...plugins.map((plugin, index) => {
        const marker = index === stateToDraw.index ? ">" : " ";
        const checked = stateToDraw.selected.has(index) ? "x" : " ";
        return `${marker} [${checked}] ${plugin.id}  ${plugin.label}`;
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
      const next = reducePluginSelection(state, key, plugins.length);
      if (next.done) {
        stdout.write("\n");
        cleanup();
        if (next.cancelled) {
          reject(new Error("Plugin selection cancelled."));
          return;
        }
        resolve(next.indexes.map((index) => plugins[index].id));
        return;
      }

      stdout.write(`\u001b[${drawn}A\u001b[J`);
      state = { index: next.index, selected: next.selected };
      drawn = render(state);
    };

    stdin.on("data", onData);
  });
}
