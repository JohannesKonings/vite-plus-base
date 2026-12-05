import { PINNED_ACTIONS } from "./actions/pinnedActions.ts";

/** Release tag of the pinned setup-vp commit. Workflows pin that commit, not the tag. */
export const DEFAULT_SETUP_VP_VERSION = PINNED_ACTIONS["voidzero-dev/setup-vp"].version;

export const DEFAULT_BRANCH = "main";

/** Explicit GitHub-hosted image. The floating ubuntu-latest label is not used. */
export const DEFAULT_RUNNER = "ubuntu-24.04";
