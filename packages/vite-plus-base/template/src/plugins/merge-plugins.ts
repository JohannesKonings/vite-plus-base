import type {
  BingoBlock,
  BingoCreation,
  BingoExclude,
  BingoPlugin,
  BingoPreset,
} from "../../../src/workspace-config.ts";
import { blockPackageJson } from "../blocks/blockPackageJson/blockPackageJson.ts";

export type ListedBlock = {
  block: BingoBlock;
  plugin: string;
};

const BASE_PLUGIN = "@jaykingson/vite-plus-base";

export function listBaseBlocks(blocks: BingoBlock[]): ListedBlock[] {
  return blocks.map((block) => ({ block, plugin: BASE_PLUGIN }));
}

export function mergePluginBlocks(input: {
  base?: ListedBlock[];
  plugins?: BingoPlugin;
  exclude?: BingoExclude[];
}): ListedBlock[] {
  const expanded = [...(input.base ?? []), ...expandPlugins(input.plugins)];
  const kept = expanded.filter((entry) => !isExcluded(entry.block, input.exclude ?? []));
  const overridden = collapseSameNames(kept);
  assertNoRangeConflicts(overridden);
  return overridden;
}

export function declaredDependencyRanges(block: BingoBlock): Record<string, string> {
  const ranges: Record<string, string> = {};

  for (const method of ["produce", "transition"] as const) {
    const create = block[method];
    if (typeof create !== "function") {
      continue;
    }

    let creation: BingoCreation | undefined;
    try {
      creation = create({ options: {}, props: {} });
    } catch {
      continue;
    }

    for (const extension of creation?.extensions ?? []) {
      if (extension.block !== blockPackageJson && extension.block?.about?.name !== "Package JSON") {
        continue;
      }

      const dependencies = extension.props?.properties?.devDependencies;
      if (!dependencies) {
        continue;
      }

      for (const [name, range] of Object.entries(dependencies)) {
        const previous = ranges[name];
        if (previous && previous !== range) {
          throw rangeConflict(blockName(block), blockName(block), name, previous, range);
        }
        ranges[name] = range;
      }
    }
  }

  return ranges;
}

function expandPlugins(plugins: BingoPlugin, pluginName?: string): ListedBlock[] {
  if (!plugins) {
    return [];
  }

  if (Array.isArray(plugins)) {
    return plugins.flatMap((entry) => expandPlugins(entry));
  }

  if (isPreset(plugins)) {
    const name = plugins.about?.name || pluginName || "inline";
    return plugins.blocks.flatMap((block) => expandPlugins(block, name));
  }

  if (isBlock(plugins)) {
    return [{ block: plugins, plugin: pluginName || "inline" }];
  }

  return [];
}

function isPreset(value: unknown): value is BingoPreset {
  if (!value || typeof value !== "object" || !("blocks" in value)) {
    return false;
  }

  return Array.isArray(value.blocks);
}

function isBlock(value: unknown): value is BingoBlock {
  if (typeof value === "function") {
    return true;
  }

  return !!value && typeof value === "object" && !isPreset(value);
}

function isExcluded(block: BingoBlock, exclude: BingoExclude[]): boolean {
  return exclude.some((entry) => {
    if (typeof entry === "string") {
      return block.about?.name === entry;
    }

    return entry === block;
  });
}

function collapseSameNames(blocks: ListedBlock[]): ListedBlock[] {
  const result: ListedBlock[] = [];

  for (const entry of blocks) {
    const name = entry.block.about?.name;
    if (!name) {
      result.push(entry);
      continue;
    }

    const previousIndex = result.findIndex((candidate) => candidate.block.about?.name === name);
    if (previousIndex === -1) {
      result.push(entry);
      continue;
    }

    assertRangesCompatible(result[previousIndex], entry);
    result.splice(previousIndex, 1);
    result.push(entry);
  }

  return result;
}

function assertNoRangeConflicts(blocks: ListedBlock[]): void {
  const owners = new Map<string, { block: string; range: string }>();

  for (const entry of blocks) {
    for (const [name, range] of Object.entries(declaredDependencyRanges(entry.block))) {
      const owner = owners.get(name);
      if (owner && owner.range !== range) {
        throw rangeConflict(owner.block, blockName(entry.block), name, owner.range, range);
      }
      if (!owner) {
        owners.set(name, { block: blockName(entry.block), range });
      }
    }
  }
}

function assertRangesCompatible(earlier: ListedBlock, later: ListedBlock): void {
  const previous = declaredDependencyRanges(earlier.block);
  const next = declaredDependencyRanges(later.block);

  for (const [name, range] of Object.entries(next)) {
    const existing = previous[name];
    if (existing && existing !== range) {
      throw rangeConflict(blockName(earlier.block), blockName(later.block), name, existing, range);
    }
  }
}

function blockName(block: BingoBlock): string {
  return block.about?.name ?? "anonymous";
}

function rangeConflict(
  left: string,
  right: string,
  name: string,
  leftRange: string,
  rightRange: string,
): Error {
  return new Error(
    `Blocks "${left}" and "${right}" declare different ranges for "${name}": "${leftRange}" vs "${rightRange}".`,
  );
}
