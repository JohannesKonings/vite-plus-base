import { formatPinnedUses, type PinnedAction } from "./pinnedActions.ts";

export function resolveUses(action: PinnedAction): string {
  return formatPinnedUses(action);
}
