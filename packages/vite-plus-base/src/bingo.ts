import type { AnyShape } from "bingo";
import type { Base, BlockWithProps } from "bingo-stratum";

import { base as stratumBase } from "../template/src/base.ts";
import { blockPackageJson as packageJsonBlock } from "../template/src/blocks/blockPackageJson/blockPackageJson.ts";

export type {
  BingoBlock,
  BingoConfig,
  BingoExclude,
  BingoPlugin,
  BingoPreset,
  PackageBingoConfig,
} from "./workspace-config.ts";

/** Props a plugin passes to {@link blockPackageJson} to declare package.json changes. */
export interface PackageJsonBlockProps {
  directory?: string;
  name?: string;
  packageOnly?: boolean;
  properties?: {
    devDependencies?: Record<string, string>;
  };
}

/** Stratum base used to author blocks and presets. */
export const base: Base<AnyShape> = stratumBase as unknown as Base<AnyShape>;

/** Block that writes package.json devDependencies. Existing specifiers win. */
export const blockPackageJson: BlockWithProps<
  PackageJsonBlockProps,
  Record<string, unknown>
> = packageJsonBlock as unknown as BlockWithProps<PackageJsonBlockProps, Record<string, unknown>>;
