/**
 * Pin for the Archify skills fetched when `bingo.blockArchify` is set.
 * The release zip is the v3.3.2 asset. It contains the `archify` skill and not
 * `archify-pr`, so those four files are fetched from the same commit and checked
 * with the hashes below.
 */
export const ARCHIFY_SOURCE = {
  repository: "https://github.com/tt-a1i/archify",
  tag: "v3.3.2",
  sha: "a0199aab7bc1e87821c286f9b297afb8f98894ec",
  releaseUrl: "https://github.com/tt-a1i/archify/releases/download/v3.3.2/archify.zip",
  releaseSha256: "932d915f83fdbf44796cc6b20b085455a763491306e1b8dee92047e11dddc0ea",
} as const;

export const ARCHIFY_PR_FILE_SHA256 = {
  "archify-pr/LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
  "archify-pr/SKILL.md": "0b5dd9b781a27d8d2d342c6b4239104d75bfeb4f27fc8c3b677a264b0198ee97",
  "archify-pr/bin/archify-pr.mjs":
    "19f1a75cad4122b0c3d30d464006e13a00142de932b2fff8790c59bbd4230788",
  "archify-pr/references/pr-workflow.md":
    "dc671e0210f8bee9409c6453ab2b06ad80612753d1e4e4a0efe83fc85abcff5f",
} as const;
