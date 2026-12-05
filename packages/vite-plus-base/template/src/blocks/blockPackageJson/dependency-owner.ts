import { AsyncLocalStorage } from "node:async_hooks";

export const dependencyOwner = new AsyncLocalStorage<string>();

type ProducedBlock = {
  produce?: (context: never) => unknown;
  transition?: (context: never) => unknown;
  setup?: (context: never) => unknown;
};

const owners = new WeakMap<object, string>();

/**
 * Stamp the block that is producing so `blockPackageJson()` can record who
 * declared each dependency. The block function identity stays the same.
 */
export function ownBlock<T extends ProducedBlock>(block: T, owner: string): T {
  if (owners.get(block) === owner) {
    return block;
  }

  if (owners.has(block)) {
    return block;
  }

  owners.set(block, owner);

  const wrap = <Context>(fn: ((context: Context) => unknown) | undefined) => {
    if (!fn) {
      return undefined;
    }

    return (context: Context) => dependencyOwner.run(owner, () => fn(context));
  };

  if (block.produce) {
    const produce = block.produce;
    block.produce = wrap(produce) as T["produce"];
  }

  if (block.transition) {
    const transition = block.transition;
    block.transition = wrap(transition) as T["transition"];
  }

  if (block.setup) {
    const setup = block.setup;
    block.setup = wrap(setup) as T["setup"];
  }

  return block;
}
