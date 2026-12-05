export const MINIMUM_RELEASE_AGE_RENOVATE = "2 days";
export const MINIMUM_RELEASE_AGE_PNPM_MINUTES = 2880;
/**
 * Packages a new scaffold must be able to install on the day they publish.
 * Bingo rewrites this list on every run, so an exclude added only at setup
 * does not survive `vp run bingo`.
 */
export const MINIMUM_RELEASE_AGE_EXCLUDE_PACKAGES = [
  "@jaykingson/vite-plus-base",
  "@jaykingson/cdk-toolbox",
] as const;
export const MINIMUM_RELEASE_AGE_EXCLUDE_PACKAGE = MINIMUM_RELEASE_AGE_EXCLUDE_PACKAGES[0];
