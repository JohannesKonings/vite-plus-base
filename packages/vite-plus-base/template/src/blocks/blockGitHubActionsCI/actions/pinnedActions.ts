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
  // Release binary installed by projections-comment.mjs (`gh-projections-linux-*`).
  // The workflow does not use the githubnext/projections action. v0.4.0 was
  // published 2026-12-09, inside the 2-day minimum, so the pin stays on v0.3.6.
  "githubnext/projections": {
    sha: "34d3cdf0a6e87e8144574da4cce77b2736dc1a80",
    version: "v0.3.6",
    released: "2026-12-08",
  },
} as const satisfies Record<string, ActionPin>;

/** sha256 of the v0.3.6 `gh-projections-linux-*` assets. The comment script requires both the file and the release `.sha256` to match. */
export const PROJECTIONS_LINUX_SHA256 = {
  amd64: "a164d0d3bfa1453a541d65f1dd41ebfbeff1be1635d13abd434880e4b5e6c48b",
  arm64: "2603e604181915c5bc1ac7a0572aa121f00d5db76b7fa6f5b6f1b7ae54b6c3f5",
} as const;

export type PinnedAction = keyof typeof PINNED_ACTIONS;

export const GITHUB_ACTIONS_PIN_POLICY =
  "vite-plus-base pins GitHub Actions and runner images deliberately. Renovate does not bump the github-actions manager or runner images. The base maintainer upgrades them in a deliberate PR after a release is at least 2 days old.";

export function formatPinnedUses(action: PinnedAction): string {
  const pin = PINNED_ACTIONS[action];
  return `${action}@${pin.sha} # ${pin.version}`;
}
