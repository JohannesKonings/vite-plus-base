import type { Base } from "bingo-stratum";

export declare const base: Base;

export declare function blockPackageJson(props: {
  properties?: {
    name?: string;
    devDependencies?: Record<string, string>;
    enforcedDevDependencies?: string[];
    existingPackage?: Record<string, unknown>;
  };
}): any;

export declare function createVitePlusBaseTemplate(toolboxBlocks?: readonly unknown[]): unknown;

export declare function loadToolboxBlocks(options: {
  directory: string;
  files: Record<string, unknown>;
}): Promise<unknown>;

export declare function directoryFromArgv(argv: readonly string[]): string;

export declare function runBingoTransition(argv?: readonly string[]): Promise<void>;

export declare function runTemplateBin(argv?: readonly string[]): Promise<number>;
