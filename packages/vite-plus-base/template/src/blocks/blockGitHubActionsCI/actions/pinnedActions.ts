/**
 * Third-party actions this template generates.
 * Each pin is the newest stable release that was at least 2 days old
 * when the base maintainer last upgraded it.
 * Workflows reference the commit. The version comment is the release tag.
 */
export interface ActionPin {
  sha: string;
  version: string;
  released: string;
}

export const PINNED_ACTIONS = {
  "actions/checkout": {
    sha: "3d3c42e5aac5ba805825da76410c181273ba90b1",
    version: "v7.0.1",
    released: "2026-07-20",
  },
  "voidzero-dev/setup-vp": {
    sha: "cab1ab9eaff52d4857875f4f2c016e36af8f2c76",
    version: "v1.22.0",
    released: "2026-10-23",
  },
  "changesets/action/select-mode": {
    sha: "ae32849d5ba541f9ae29e40e22a623bc13562f51",
    version: "v2.1.2",
    released: "2026-09-07",
  },
  "changesets/action/version": {
    sha: "ae32849d5ba541f9ae29e40e22a623bc13562f51",
    version: "v2.1.2",
    released: "2026-09-07",
  },
  "changesets/action/pack": {
    sha: "ae32849d5ba541f9ae29e40e22a623bc13562f51",
    version: "v2.1.2",
    released: "2026-09-07",
  },
  "changesets/action/publish": {
    sha: "ae32849d5ba541f9ae29e40e22a623bc13562f51",
    version: "v2.1.2",
    released: "2026-09-07",
  },
  // Release installed by sem-comment.mjs. The action posts its own table, so the
  // workflow renders the sticky comment from `sem diff --format json` instead.
  "Ataraxy-Labs/sem/action": {
    sha: "036dde8e9cbeb2e9a835a87558f9ec306415a9bf",
    version: "v0.30.1",
    released: "2026-11-10",
  },
} as const satisfies Record<string, ActionPin>;

export type PinnedAction = keyof typeof PINNED_ACTIONS;

export const GITHUB_ACTIONS_PIN_POLICY =
  "vite-plus-base pins GitHub Actions and runner images deliberately. Renovate does not bump the github-actions manager or runner images. The base maintainer upgrades them in a deliberate PR after a release is at least 2 days old.";

export function formatPinnedUses(action: PinnedAction): string {
  const pin = PINNED_ACTIONS[action];
  return `${action}@${pin.sha} # ${pin.version}`;
}
