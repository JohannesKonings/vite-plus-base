import { createInterface } from "node:readline/promises";

import type { VitePlusBasePlugin, VitePlusBasePluginStringOption } from "../../../src/plugin.ts";

const OPTION_FLAG = /^--([A-Za-z0-9][A-Za-z0-9_-]*)\.([A-Za-z0-9][A-Za-z0-9_-]*)(?:=([\s\S]*))?$/;

export function splitPluginOptionArgs(args: readonly string[]): {
  args: string[];
  flags: Record<string, Record<string, string>>;
} {
  const flags: Record<string, Record<string, string>> = {};
  const rest: string[] = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index] ?? "";
    const match = OPTION_FLAG.exec(arg);
    if (!match) {
      rest.push(arg);
      continue;
    }

    const id = match[1] ?? "";
    const name = match[2] ?? "";
    let value = match[3];
    if (value === undefined) {
      const next = args[index + 1];
      if (next === undefined || next.startsWith("-")) {
        throw new Error(`Missing value for --${id}.${name}.`);
      }
      value = next;
      index += 1;
    }

    const pluginFlags = flags[id] ?? {};
    pluginFlags[name] = value;
    flags[id] = pluginFlags;
  }

  return { args: rest, flags };
}

export async function resolvePluginOptionValues(options: {
  ask?: (
    plugin: VitePlusBasePlugin,
    optionName: string,
    schema: VitePlusBasePluginStringOption,
  ) => Promise<string>;
  flags: Readonly<Record<string, Readonly<Record<string, string>>>>;
  plugins: readonly VitePlusBasePlugin[];
  tty: boolean;
}): Promise<Record<string, Record<string, string>>> {
  const known = new Set(options.plugins.map((plugin) => plugin.id));
  for (const id of Object.keys(options.flags)) {
    if (!known.has(id)) {
      const selected = [...known].join(", ") || "(none)";
      throw new Error(`--${id}.* does not match a selected plugin id. Selected ids: ${selected}.`);
    }
  }

  const resolved: Record<string, Record<string, string>> = {};
  for (const plugin of options.plugins) {
    const flags = options.flags[plugin.id] ?? {};
    const values: Record<string, string> = {};
    for (const [name, schema] of Object.entries(plugin.options ?? {})) {
      if (flags[name] !== undefined) {
        values[name] = flags[name];
        continue;
      }

      if (options.tty) {
        const ask = options.ask ?? promptForStringOption;
        values[name] = await ask(plugin, name, schema);
        continue;
      }

      if (schema.default !== undefined) {
        values[name] = schema.default;
        continue;
      }

      throw new Error(
        `Plugin "${plugin.id}" option "${name}" needs a value. Pass --${plugin.id}.${name} <value>.`,
      );
    }

    for (const name of Object.keys(flags)) {
      if (plugin.options?.[name] === undefined) {
        throw new Error(`Plugin "${plugin.id}" has no option "${name}".`);
      }
    }

    resolved[plugin.id] = values;
  }

  return resolved;
}

async function promptForStringOption(
  plugin: VitePlusBasePlugin,
  optionName: string,
  schema: VitePlusBasePluginStringOption,
): Promise<string> {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    if (schema.default !== undefined) {
      return schema.default;
    }
    throw new Error(`Pass --${plugin.id}.${optionName} <value>.`);
  }

  const hint = schema.default !== undefined ? ` (${schema.default})` : "";
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = (await rl.question(`${schema.message}${hint}: `)).trim();
    if (answer.length > 0) {
      return answer;
    }
    if (schema.default !== undefined) {
      return schema.default;
    }
    throw new Error(`Pass --${plugin.id}.${optionName} <value>.`);
  } finally {
    rl.close();
  }
}
