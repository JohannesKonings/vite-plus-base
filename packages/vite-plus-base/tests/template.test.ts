import { readFileSync } from "node:fs";

import { prepareOptions, produceTemplate, type Template } from "bingo";
import { describe, expect, it } from "vite-plus/test";

import { projectDependencyCruiserConfig } from "../template/src/blocks/blockAgentSkills/dependencyCruiserConfig.ts";
import { GITHUB_ACTIONS_PIN_POLICY } from "../template/src/blocks/blockGitHubActionsCI/actions/pinnedActions.ts";
import {
  scaffoldBasePackageVersion,
  scaffoldViteConfigSource,
} from "../template/src/blocks/blockScaffoldViteConfig.ts";
import { checksAgentDoc } from "../template/src/blocks/checksDoc.ts";
import { getPackageDependency } from "../template/src/data/packageData.ts";
import template from "../template/src/template.ts";
import { typescriptAgentDoc } from "../template/src/blocks/typescriptDoc.ts";

const stratumTemplate = template as unknown as Template;

function parseRenovateJson(source: string) {
  const withoutComments = source
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n");
  return JSON.parse(withoutComments) as {
    $schema: string;
    extends: string[];
    minimumReleaseAge: string;
    packageRules: Array<Record<string, unknown>>;
    vulnerabilityAlerts: { enabled: boolean };
  };
}

const pinnedActionRules = [
  {
    description: GITHUB_ACTIONS_PIN_POLICY,
    matchManagers: ["github-actions"],
    enabled: false,
  },
  {
    description:
      "Runner images (runs-on) are pinned by vite-plus-base to an explicit image. Renovate does not bump github-runners.",
    matchDatasources: ["github-runners"],
    enabled: false,
  },
];

function readVsCodeSettings(files: { ".vscode"?: unknown } | undefined) {
  const vscodeDirectory = files?.[".vscode"];
  if (!vscodeDirectory || typeof vscodeDirectory !== "object") {
    throw new Error("expected .vscode directory");
  }

  const settingsJson = (vscodeDirectory as { "settings.json"?: unknown })["settings.json"];
  if (typeof settingsJson !== "string") {
    throw new Error("expected .vscode/settings.json");
  }

  return JSON.parse(settingsJson) as Record<string, unknown>;
}

function readVsCodeExtensions(files: { ".vscode"?: unknown } | undefined) {
  const vscodeDirectory = files?.[".vscode"];
  if (!vscodeDirectory || typeof vscodeDirectory !== "object") {
    throw new Error("expected .vscode directory");
  }

  const extensionsJson = (vscodeDirectory as { "extensions.json"?: unknown })["extensions.json"];
  if (typeof extensionsJson !== "string") {
    throw new Error("expected .vscode/extensions.json");
  }

  return JSON.parse(extensionsJson) as { recommendations?: string[] };
}

function readNestedFile(files: Record<string, unknown> | undefined, pathSegments: string[]) {
  let current: unknown = files;

  for (const segment of pathSegments) {
    if (!current || typeof current !== "object") {
      return undefined;
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return typeof current === "string" ? current : undefined;
}

const existingPackageJson = JSON.stringify({
  name: "app",
  version: "1.0.0",
  private: true,
  type: "module",
  scripts: {
    check: "vp check",
  },
  devDependencies: {
    vite: "catalog:",
  },
  devEngines: {
    packageManager: {
      name: "pnpm",
      version: "12.23.0",
      onFail: "download",
    },
    runtime: {
      name: "node",
      version: "^26.13.1",
      onFail: "download",
    },
  },
  engines: {
    node: ">=26.13.1",
  },
});

const existingPackageData = JSON.parse(existingPackageJson);
const templateOptions = { preset: "default", name: "app", packageData: existingPackageData };

describe("vite-plus-base-template", () => {
  it("adds dependency-cruiser without changing other package.json fields in setup mode", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg).toEqual({
      name: "app",
      version: "1.0.0",
      private: true,
      type: "module",
      scripts: {
        check: "vp check",
        prepare: "vp config",
        test: "vp test",
        "check-all": "vp check --continue-on-error && vp run check-packages && vp test",
      },
      devDependencies: {
        vite: "catalog:",
        "dependency-cruiser": "^18.5.0",
        "@jaykingson/vite-plus-base": scaffoldBasePackageVersion,
        "@types/node": "^26.6.10",
        tsrs: getPackageDependency("tsrs"),
      },
      devEngines: {
        packageManager: {
          name: "pnpm",
          version: "12.23.0",
          onFail: "download",
        },
        runtime: {
          name: "node",
          version: "^26.13.1",
          onFail: "download",
        },
      },
      engines: {
        node: ">=26.13.1",
      },
    });
    expect(creation.files?.[".dependency-cruiser.cjs"]).toContain(
      "dependency-cruiser/configs/recommended",
    );
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        ".agents",
        "skills",
        "setup-matt-pocock-skills",
        "SKILL.md",
      ]),
    ).toContain("setup-matt-pocock-skills");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "issue-tracker.md",
      ]),
    ).toContain("gh issue create");
    expect(creation.files?.["AGENTS.md"]).toContain("## Agent skills");
    expect(creation.files?.["AGENTS.md"]).toContain("docs/agents/typescript.md");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "typescript.md",
      ]),
    ).toBe(typescriptAgentDoc);
    expect(creation.scripts?.[0]).toMatchObject({ commands: ["vp install"] });
    expect(creation.suggestions?.some((line) => line.includes("dependency-cruiser"))).toBe(true);
    expect(readVsCodeSettings(creation.files)).toEqual({
      "editor.defaultFormatter": "oxc.oxc-vscode",
      "[javascript]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "[javascriptreact]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "[typescript]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "[typescriptreact]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "oxc.disableNestedConfig": true,
      "oxc.fmt.disableNestedConfig": true,
      "editor.formatOnSave": true,
      "editor.formatOnSaveMode": "file",
      "editor.codeActionsOnSave": {
        "source.fixAll.oxc": "explicit",
      },
      "npm.scriptRunner": "vp",
      "js/ts.experimental.useTsgo": true,
      "js/ts.tsdk.path": "./node_modules/tsrs/tsdk",
      "json.schemaDownload.enable": true,
    });
    expect(readVsCodeExtensions(creation.files)).toEqual({
      recommendations: ["VoidZero.vite-plus-extension-pack", "typescriptteam.native-preview"],
    });
  });

  it("refreshes managed files in transition mode", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies?.["dependency-cruiser"]).toBe("^18.5.0");
    expect(pkg.private).toBe(true);
    expect(creation.scripts?.[0]).toMatchObject({ commands: ["vp install"] });
  });

  it("preserves catalog dependency-cruiser version during transition", async () => {
    const packageJsonWithCatalog = JSON.stringify({
      ...JSON.parse(existingPackageJson),
      devDependencies: {
        vite: "catalog:",
        "dependency-cruiser": "catalog:",
      },
    });

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": packageJsonWithCatalog,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies?.["dependency-cruiser"]).toBe("catalog:");
    expect(pkg.devDependencies?.vite).toBe("catalog:");
  });

  it("removes the legacy undotted dependency-cruiser config during transition", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "dependency-cruiser.cjs": "module.exports = { options: {} };",
        ".dependency-cruiser.cjs": projectDependencyCruiserConfig,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const cleanupScripts = creation.scripts?.find(
      (script) => (script as { phase?: number }).phase === 1,
    ) as { commands?: string[] } | undefined;
    expect(cleanupScripts?.commands).toContain(
      "find . -name dependency-cruiser.cjs -not -path '*/node_modules/*' -not -path '*/.git/*' -delete",
    );
    expect(cleanupScripts?.commands).not.toContain(
      "find . -name .dependency-cruiser.cjs -not -path '*/node_modules/*' -not -path '*/.git/*' -delete",
    );
    expect(creation.files?.[".dependency-cruiser.cjs"]).toBeUndefined();
  });

  it("removes legacy .cursor/skills during transition", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        ".cursor": {
          skills: {
            "dependency-cruiser": {
              "SKILL.md": "stale skill",
            },
          },
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.scripts).toContainEqual(
      expect.objectContaining({
        phase: 1,
        commands: expect.arrayContaining([
          "find . -path '*/.cursor/skills/*' -not -path '*/node_modules/*' -not -path '*/.git/*' -delete",
          "find . -type d -path '*/.cursor/skills' -not -path '*/node_modules/*' -not -path '*/.git/*' -delete",
        ]),
        silent: true,
      }),
    );
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        ".agents",
        "skills",
        "setup-matt-pocock-skills",
        "SKILL.md",
      ]),
    ).toContain("setup-matt-pocock-skills");
  });

  it("adds dependency-cruiser when template files already exist on disk", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        ".dependency-cruiser.cjs": projectDependencyCruiserConfig,
        ".cursor": {
          skills: {
            "dependency-cruiser": {
              "SKILL.md": "stale skill",
            },
          },
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies?.["dependency-cruiser"]).toBe("^18.5.0");
    expect(pkg.private).toBe(true);
    expect(creation.files?.[".dependency-cruiser.cjs"]).toBeUndefined();
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        ".agents",
        "skills",
        "setup-matt-pocock-skills",
        "SKILL.md",
      ]),
    ).toContain("setup-matt-pocock-skills");
  });

  it("writes a starter vite config when the repository has none", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.["vite.config.ts"]).toBe(scaffoldViteConfigSource);
  });

  it("leaves an existing vite.config.ts in place", async () => {
    const viteConfig = `export default { test: { passWithNoTests: false } };\n`;
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "vite.config.ts": viteConfig,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.["vite.config.ts"]).toBeUndefined();
  });

  it("uses name from defineWorkspaceConfig in vite.config.ts", async () => {
    const viteConfig = `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: {
      name: "from-vite-config",
    },
  },
});`;

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "vite.config.ts": viteConfig,
        ".dependency-cruiser.cjs": projectDependencyCruiserConfig,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.name).toBe("from-vite-config");
  });

  it("generates GLOSSARY-MAP.md from bingo.blockAgentSkills.glossaryMap in vite.config.ts", async () => {
    const viteConfig = `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  bingo: {
    blockPackageJson: {
      name: "my-monorepo",
    },
    blockAgentSkills: {
      glossaryMap: {
        root: {
          glossary: "GLOSSARY.md",
          adr: "docs/adr",
        },
        "packages/app": {
          glossary: "packages/app/GLOSSARY.md",
        },
      },
    },
  },
});`;

    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "vite.config.ts": viteConfig,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.["GLOSSARY-MAP.md"]).toContain("| root | GLOSSARY.md | docs/adr |");
    expect(creation.files?.["GLOSSARY-MAP.md"]).toContain(
      "| packages/app | packages/app/GLOSSARY.md |",
    );
    expect(creation.files?.["AGENTS.md"]).toContain("GLOSSARY-MAP.md");
  });

  it("preserves customized agent docs during transition", async () => {
    const customAgentsMd = `# Agent instructions

## Agent skills

### Issue tracker

Custom issue tracker summary. See \`docs/agents/issue-tracker.md\`.

### Status surfaces

Keep this custom subsection.

## Before starting work

1. Confirm lane
`;

    const customGlossaryMap = "# Glossary map\n\nCustom glossary map content.\n";
    const customIssueTracker = "# Issue tracker: GitHub\n\nCustom repo-specific tracker.\n";

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        ".dependency-cruiser.cjs": projectDependencyCruiserConfig,
        "AGENTS.md": customAgentsMd,
        "GLOSSARY-MAP.md": customGlossaryMap,
        docs: {
          agents: {
            "issue-tracker.md": customIssueTracker,
            "triage-labels.md": "# Triage Labels\n\nCustom labels.\n",
            "domain.md": "# Domain Docs\n\nCustom domain docs.\n",
          },
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.["AGENTS.md"]).toBeUndefined();
    expect(creation.files?.["GLOSSARY-MAP.md"]).toBeUndefined();
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "issue-tracker.md",
      ]),
    ).toBeUndefined();
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        ".agents",
        "skills",
        "setup-matt-pocock-skills",
        "SKILL.md",
      ]),
    ).toContain("setup-matt-pocock-skills");
  });

  it("preserves extra AGENTS.md subsections when patching canonical ones", async () => {
    const existingAgentsMd = `# Agent instructions

## Agent skills

### Issue tracker

Old summary. See \`docs/agents/issue-tracker.md\`.

### Status surfaces

Custom status surfaces section.

## Before starting work

1. Confirm lane
`;

    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "AGENTS.md": existingAgentsMd,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.["AGENTS.md"]).toContain("### Status surfaces");
    expect(creation.files?.["AGENTS.md"]).toContain("Custom status surfaces section.");
    expect(creation.files?.["AGENTS.md"]).toContain("Issues live in GitHub Issues.");
    expect(creation.files?.["AGENTS.md"]).toContain("## Before starting work");
  });

  it("uses packageData from prepareOptions like transition CLI", async () => {
    const options = await prepareOptions(stratumTemplate, {
      existing: { preset: "default" },
      files: {
        "package.json": existingPackageJson,
        ".dependency-cruiser.cjs": projectDependencyCruiserConfig,
      },
    });

    expect(options.name).toBe("app");
    expect(options.packageData).toMatchObject(existingPackageData);

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options,
      files: {
        "package.json": existingPackageJson,
        ".dependency-cruiser.cjs": projectDependencyCruiserConfig,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies?.["dependency-cruiser"]).toBe("^18.5.0");
    expect(pkg.private).toBe(true);
  });

  it("points VS Code at the repo tsrs SDK and keeps other settings", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        ".vscode": {
          "settings.json": `${JSON.stringify({ "editor.formatOnSave": true }, null, 2)}\n`,
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(readVsCodeSettings(creation.files)).toEqual({
      "editor.defaultFormatter": "oxc.oxc-vscode",
      "[javascript]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "[javascriptreact]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "[typescript]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "[typescriptreact]": { "editor.defaultFormatter": "oxc.oxc-vscode" },
      "oxc.disableNestedConfig": true,
      "oxc.fmt.disableNestedConfig": true,
      "editor.formatOnSave": true,
      "editor.formatOnSaveMode": "file",
      "editor.codeActionsOnSave": {
        "source.fixAll.oxc": "explicit",
      },
      "npm.scriptRunner": "vp",
      "js/ts.experimental.useTsgo": true,
      "js/ts.tsdk.path": "./node_modules/tsrs/tsdk",
      "json.schemaDownload.enable": true,
    });
    expect(readVsCodeExtensions(creation.files)).toEqual({
      recommendations: ["VoidZero.vite-plus-extension-pack", "typescriptteam.native-preview"],
    });
  });

  it("leaves unreadable VS Code settings untouched", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        ".vscode": {
          "settings.json": "{\n  // comment\n}\n",
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.[".vscode"]).toBeUndefined();
    expect(creation.suggestions?.some((line) => line.includes("js/ts.tsdk.path"))).toBe(true);
  });

  it("preserves existing extension recommendations", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        ".vscode": {
          "extensions.json": `${JSON.stringify({ recommendations: ["dbaeumer.vscode-eslint"] }, null, 2)}\n`,
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(readVsCodeExtensions(creation.files)).toEqual({
      recommendations: [
        "VoidZero.vite-plus-extension-pack",
        "dbaeumer.vscode-eslint",
        "typescriptteam.native-preview",
      ],
    });
  });

  it("emits GitHub Actions CI workflows in setup mode", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const ciWorkflow = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "workflows",
      "ci.yaml",
    ]);
    const prepareAction = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "actions",
      "prepare",
      "action.yaml",
    ]);

    expect(ciWorkflow).toContain("name: CI");
    expect(ciWorkflow).toContain("runs-on: ubuntu-26.04");
    expect(ciWorkflow).not.toContain("ubuntu-latest");
    expect(ciWorkflow).toContain(
      "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    );
    expect(ciWorkflow).toContain("uses: ./.github/actions/prepare");
    expect(ciWorkflow).toContain("vp install --frozen-lockfile");
    expect(ciWorkflow).toContain("vp run check-all");
    expect(ciWorkflow).not.toContain("\n        run: vp check\n");
    expect(ciWorkflow).not.toContain("\n        run: vp test\n");
    expect(ciWorkflow).toContain("vp build");
    expect(ciWorkflow).not.toContain("pnpm/action-setup");

    const semWorkflow = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "workflows",
      "sem.yaml",
    ]);
    expect(semWorkflow).toContain("name: sem");
    expect(semWorkflow).toContain("opened");
    expect(semWorkflow).toContain("synchronize");
    expect(semWorkflow).toContain("reopened");
    expect(semWorkflow).toContain("contents: read");
    expect(semWorkflow).toContain("pull-requests: write");
    expect(semWorkflow).toContain("github.event.pull_request.head.repo.fork == false");
    expect(semWorkflow).toContain("runs-on: ubuntu-26.04");
    expect(semWorkflow).not.toContain("ubuntu-latest");
    expect(semWorkflow).toContain(
      "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    );
    expect(semWorkflow).toContain("fetch-depth: 0");
    expect(semWorkflow).toContain("run: node .github/scripts/sem-comment.mjs");
    expect(semWorkflow).toContain("SEM_VERSION: v0.30.1");
    expect(semWorkflow).toContain("SEM_COMMIT: 036dde8e9cbeb2e9a835a87558f9ec306415a9bf");
    expect(semWorkflow).toContain("continue-on-error: true");
    expect(semWorkflow).not.toContain("Ataraxy-Labs/sem/action@");

    const semScript = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "scripts",
      "sem-comment.mjs",
    ]);
    expect(semScript).toContain('"diff", "--from"');
    expect(semScript).toContain('"--format", "json"');
    expect(semScript).toContain("<details>");
    expect(semScript).toContain("<!-- sem-entity-diff -->");

    const projectionsWorkflow = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "workflows",
      "projections.yaml",
    ]);
    expect(projectionsWorkflow).toContain("name: projections");
    expect(projectionsWorkflow).toContain("opened");
    expect(projectionsWorkflow).toContain("synchronize");
    expect(projectionsWorkflow).toContain("reopened");
    expect(projectionsWorkflow).toContain("contents: read");
    expect(projectionsWorkflow).toContain("pull-requests: write");
    expect(projectionsWorkflow).toContain("github.event.pull_request.head.repo.fork == false");
    expect(projectionsWorkflow).toContain("runs-on: ubuntu-26.04");
    expect(projectionsWorkflow).not.toContain("ubuntu-latest");
    expect(projectionsWorkflow).toContain(
      "uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    );
    expect(projectionsWorkflow).toContain("fetch-depth: 0");
    expect(projectionsWorkflow).toContain("uses: ./.github/actions/prepare");
    expect(projectionsWorkflow).toContain("vp install --frozen-lockfile");
    expect(projectionsWorkflow).toContain("run: node .github/scripts/projections-comment.mjs");
    expect(projectionsWorkflow).toContain("PROJECTIONS_VERSION: v0.3.6");
    expect(projectionsWorkflow).toContain(
      "PROJECTIONS_COMMIT: 34d3cdf0a6e87e8144574da4cce77b2736dc1a80",
    );
    expect(projectionsWorkflow).toContain(
      "PROJECTIONS_SHA256_AMD64: a164d0d3bfa1453a541d65f1dd41ebfbeff1be1635d13abd434880e4b5e6c48b",
    );
    expect(projectionsWorkflow).toContain("continue-on-error: true");
    expect(projectionsWorkflow).not.toContain("githubnext/projections@");

    const projectionsScript = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "scripts",
      "projections-comment.mjs",
    ]);
    expect(projectionsScript).toContain('"compare"');
    expect(projectionsScript).toContain('"--definition", "head"');
    expect(projectionsScript).toContain('"--json"');
    expect(projectionsScript).toContain("<details>");
    expect(projectionsScript).toContain("<!-- projections-diff -->");
    expect(projectionsScript).toContain("gh-projections-linux-");
    expect(projectionsScript).not.toContain("githubnext/projections@");

    const jobsProjection = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "projections",
      "github-actions-jobs.json",
    ]);
    expect(jobsProjection).toContain('".github/workflows/ci.yaml"');
    expect(jobsProjection).toContain('"extractor": "github-actions-jobs"');

    expect(prepareAction).toContain(
      "voidzero-dev/setup-vp@cab1ab9eaff52d4857875f4f2c016e36af8f2c76 # v1.22.0",
    );
    expect(prepareAction).toContain('cache: "true"');
    expect(prepareAction).toContain('run-install: "false"');
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "github-actions.md",
      ]),
    ).toContain("at least 2 days old");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "github-actions.md",
      ]),
    ).toContain(".github/workflows/sem.yaml");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "github-actions.md",
      ]),
    ).toContain(".github/workflows/projections.yaml");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "github-actions.md",
      ]),
    ).toContain("<!-- projections-diff -->");
    expect(creation.files?.["AGENTS.md"]).toContain("sem entity-diff comment");
    expect(creation.files?.["AGENTS.md"]).toContain("projections diff comment");
    expect(creation.files?.["AGENTS.md"]).toContain("docs/agents/github-actions.md");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        ".github",
        "workflows",
        "release.yaml",
      ]),
    ).toBeUndefined();
  });

  it("emits release workflow for publishable workspace packages", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "pnpm-workspace.yaml": "packages:\n  - packages/*\n",
        packages: {
          lib: {
            "package.json": JSON.stringify({
              name: "@acme/lib",
              version: "1.0.0",
              exports: { ".": "./dist/index.mjs" },
              scripts: { build: "vp pack" },
            }),
          },
          create: {
            "package.json": JSON.stringify({
              name: "@acme/create-lib",
              version: "0.0.1",
              bin: { "create-lib": "./dist/bin.mjs" },
              scripts: { build: "vp pack" },
            }),
          },
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const releaseWorkflow = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "workflows",
      "release.yaml",
    ]);

    expect(releaseWorkflow).toContain("id-token: write");
    expect(releaseWorkflow).toContain("Publish @acme/lib");
    expect(releaseWorkflow).toContain("Publish @acme/create-lib");
    expect(releaseWorkflow).toContain("pnpm publish --no-git-checks --access public");
    expect(releaseWorkflow).toContain("working-directory: packages/lib");
    expect(releaseWorkflow).toContain("working-directory: packages/create");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "ci-release.md",
      ]),
    ).toContain("npm trusted publishing");
  });

  it("replaces the release workflow with Changesets when a package is public", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "pnpm-workspace.yaml":
          "catalog:\n  vite: ^1.0.0\n\npackages:\n  - apps/*\n  - packages/*\n",
        "vite.config.ts": `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  apps: { web: {} },
  packages: {
    lib: { public: true },
    internal: { public: false },
  },
});
`,
        apps: {
          web: {
            "package.json": JSON.stringify({ name: "web", private: true }),
          },
        },
        packages: {
          lib: {
            "package.json": JSON.stringify({ name: "@acme/lib", version: "1.0.0" }),
          },
          internal: {
            "package.json": JSON.stringify({ name: "@acme/internal", private: true }),
          },
        },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const releaseWorkflow = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "workflows",
      "release.yaml",
    ]);
    const changesetWorkflow = readNestedFile(creation.files as Record<string, unknown>, [
      ".github",
      "workflows",
      "changeset.yaml",
    ]);
    const config = readNestedFile(creation.files as Record<string, unknown>, [
      ".changeset",
      "config.json",
    ]);
    const pkg = JSON.parse(creation.files?.["package.json"] as string);

    expect(releaseWorkflow).toContain("changesets/action/select-mode@");
    expect(releaseWorkflow).toContain("changesets/action/version@");
    expect(releaseWorkflow).toContain("changesets/action/pack@");
    expect(releaseWorkflow).toContain("changesets/action/publish@");
    expect(releaseWorkflow).toContain("ae32849d5ba541f9ae29e40e22a623bc13562f51 # v2.1.2");
    expect(releaseWorkflow).toContain("pr-title: Version Packages");
    expect(releaseWorkflow).toContain("script: vp run version-packages");
    expect(releaseWorkflow).toContain("id-token: write");
    expect(releaseWorkflow).toContain("vp run check-all");
    expect(releaseWorkflow).toContain("runs-on: ubuntu-26.04");
    expect(releaseWorkflow).not.toContain("pnpm publish");
    expect(changesetWorkflow).toContain("vp exec changeset status --since=origin/main");
    expect(changesetWorkflow).toContain("changeset-release/");
    expect(config).toContain('"access": "public"');
    expect(config).toContain('"baseBranch": "main"');
    expect(config).toContain('"@acme/internal"');
    expect(config).toContain('"web"');
    expect(config).not.toContain('"@acme/lib"');
    expect(pkg.devDependencies["@changesets/cli"]).toBe("catalog:");
    expect(pkg.scripts.changeset).toBe("vp exec changeset");
    expect(pkg.scripts["version-packages"]).toBe("vp exec changeset version && vp fmt");
    expect(creation.files?.["pnpm-workspace.yaml"]).toContain('"@changesets/cli": ^3.1.0');
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "changesets.md",
      ]),
    ).toContain("script: vp run version-packages");
    expect(
      readNestedFile(creation.files as Record<string, unknown>, [
        "docs",
        "agents",
        "changesets.md",
      ]),
    ).toContain("vp exec changeset version && vp fmt");
  });

  it("emits minimum release age policy in setup mode for single-package repos", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const renovateJson = parseRenovateJson(creation.files?.["renovate.json"] as string);
    expect(renovateJson).toEqual({
      $schema: "https://docs.renovatebot.com/renovate-schema.json",
      extends: ["config:recommended", "group:vitePlus"],
      minimumReleaseAge: "2 days",
      packageRules: [
        {
          description: "Allow immediate updates for @jaykingson/vite-plus-base",
          matchPackageNames: ["@jaykingson/vite-plus-base"],
          minimumReleaseAge: null,
        },
        ...pinnedActionRules,
      ],
      vulnerabilityAlerts: { enabled: true },
    });
    expect(creation.files?.["pnpm-workspace.yaml"]).toBe(
      "minimumReleaseAge: 2880\nminimumReleaseAgeStrict: true\nminimumReleaseAgeExclude:\n  - '@jaykingson/vite-plus-base'\n",
    );
    expect(creation.files?.["renovate.json"]).toContain(
      "// vite-plus-base pins GitHub Actions and runner images deliberately.",
    );
    expect(creation.files?.["renovate.json"]).toContain(
      "// Runner images (runs-on) are pinned by vite-plus-base to an explicit image.",
    );
    expect(creation.files?.["dependabot.yml"]).toBeUndefined();
  });

  it("merges minimum release age into existing pnpm-workspace.yaml for package workspaces", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "pnpm-workspace.yaml": "packages:\n  - packages/*\n",
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    expect(creation.files?.["pnpm-workspace.yaml"]).toBe(
      "minimumReleaseAge: 2880\nminimumReleaseAgeStrict: true\nminimumReleaseAgeExclude:\n  - '@jaykingson/vite-plus-base'\n\npackages:\n  - packages/*\n",
    );
    expect(parseRenovateJson(creation.files?.["renovate.json"] as string).minimumReleaseAge).toBe(
      "2 days",
    );
  });

  it("overwrites stale minimum release age settings during transition", async () => {
    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "renovate.json": JSON.stringify({
          extends: ["config:recommended"],
          minimumReleaseAge: "7 days",
          vulnerabilityAlerts: false,
        }),
        "pnpm-workspace.yaml":
          "minimumReleaseAge: 10080\nminimumReleaseAgeStrict: false\nminimumReleaseAgeExclude:\n  - webpack\npackages:\n  - packages/*\n",
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const renovateJson = parseRenovateJson(creation.files?.["renovate.json"] as string);
    expect(renovateJson.extends).toEqual(["config:recommended", "group:vitePlus"]);
    expect(renovateJson.minimumReleaseAge).toBe("2 days");
    expect(renovateJson.packageRules).toEqual([
      {
        description: "Allow immediate updates for @jaykingson/vite-plus-base",
        matchPackageNames: ["@jaykingson/vite-plus-base"],
        minimumReleaseAge: null,
      },
      ...pinnedActionRules,
    ]);
    expect(renovateJson.vulnerabilityAlerts).toEqual({ enabled: true });
    expect(creation.files?.["pnpm-workspace.yaml"]).toBe(
      "minimumReleaseAge: 2880\nminimumReleaseAgeStrict: true\nminimumReleaseAgeExclude:\n  - 'webpack'\n  - '@jaykingson/vite-plus-base'\n\npackages:\n  - packages/*\n",
    );
  });

  it("keeps existing minimumReleaseAgeExclude entries and appends missing packages", async () => {
    const { mergePnpmWorkspaceYaml } =
      await import("../template/src/blocks/blockPackageJson/pnpm-workspace.ts");

    expect(
      mergePnpmWorkspaceYaml(
        [
          "minimumReleaseAge: 10080",
          "minimumReleaseAgeStrict: false",
          "minimumReleaseAgeExclude:",
          "  - vite-plus",
          "  - '@voidzero-dev/*'",
          "  - oxlint",
          "  - vitest",
          "  - '@jaykingson/vite-plus-base'",
          "  - vite-plus",
          "packages:",
          "  - packages/*",
          "",
        ].join("\n"),
        ["@example/example-plugin", "@jaykingson/vite-plus-base", "  @example/example-plugin  "],
      ),
    ).toBe(
      [
        "minimumReleaseAge: 2880",
        "minimumReleaseAgeStrict: true",
        "minimumReleaseAgeExclude:",
        "  - 'vite-plus'",
        "  - '@voidzero-dev/*'",
        "  - 'oxlint'",
        "  - 'vitest'",
        "  - '@jaykingson/vite-plus-base'",
        "  - '@example/example-plugin'",
        "",
        "packages:",
        "  - packages/*",
        "",
      ].join("\n"),
    );
  });

  it("writes the tsrs pin into the pnpm catalog and keeps catalog:", async () => {
    const packageJsonWithCatalog = JSON.stringify({
      ...JSON.parse(existingPackageJson),
      devDependencies: {
        vite: "catalog:",
        "@types/node": "catalog:",
        tsrs: "catalog:",
      },
    });
    const tsrs = getPackageDependency("tsrs");

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": packageJsonWithCatalog,
        "pnpm-workspace.yaml":
          "packages:\n  - packages/*\ncatalog:\n  tsrs: 7.1.0-beta.tsrs1\n  vite: 1.0.0\n",
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies?.tsrs).toBe("catalog:");
    expect(pkg.devDependencies?.["@types/node"]).toBe("catalog:");
    expect(pkg.devDependencies?.typescript).toBeUndefined();
    expect(creation.files?.["pnpm-workspace.yaml"]).toContain(`tsrs: ${tsrs}\n`);
    expect(creation.files?.["pnpm-workspace.yaml"]).toContain("vite: 1.0.0\n");
    expect(creation.files?.["pnpm-workspace.yaml"]).not.toContain("tsrs1");
  });

  it("replaces a hand-pinned tsrs version and removes direct typescript", async () => {
    const packageJsonWithTypescript = JSON.stringify({
      ...JSON.parse(existingPackageJson),
      dependencies: { typescript: "^5.6.0", left: "1.0.0" },
      devDependencies: {
        vite: "catalog:",
        typescript: "^5.6.0",
        tsrs: "7.1.0-beta.tsrs1",
      },
      optionalDependencies: { typescript: "^5.6.0" },
    });

    const creation = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": packageJsonWithTypescript,
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const pkg = JSON.parse(creation.files?.["package.json"] as string);
    expect(pkg.devDependencies?.tsrs).toBe(getPackageDependency("tsrs"));
    expect(pkg.devDependencies?.typescript).toBeUndefined();
    expect(pkg.dependencies?.typescript).toBeUndefined();
    expect(pkg.dependencies?.left).toBe("1.0.0");
    expect(pkg.optionalDependencies).toBeUndefined();
    expect(
      creation.suggestions?.some((line) => line.includes("Removed the direct typescript")),
    ).toBe(true);
    expect(readVsCodeSettings(creation.files)["js/ts.tsdk.path"]).toBe("./node_modules/tsrs/tsdk");
  });

  it("adds the recursive check-all step when a package defines it and drops it on the next bingo", async () => {
    const workspace = "packages:\n  - packages/*\n";
    const withCheckAll = JSON.stringify({
      name: "lib",
      scripts: { "check-all": "node check.js" },
    });
    const withoutCheckAll = JSON.stringify({ name: "lib", scripts: { build: "vp build" } });

    const added = await produceTemplate(stratumTemplate, {
      mode: "setup",
      options: templateOptions,
      files: {
        "package.json": existingPackageJson,
        "pnpm-workspace.yaml": workspace,
        packages: { lib: { "package.json": withCheckAll } },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const addedPackage = JSON.parse(added.files?.["package.json"] as string);
    expect(addedPackage.scripts.test).toBe("vp test");
    expect(addedPackage.scripts["check-all"]).toBe(
      "vp check --continue-on-error && vp run check-packages && vp test && vp run -r check-all",
    );

    const removed = await produceTemplate(stratumTemplate, {
      mode: "transition",
      options: templateOptions,
      files: {
        "package.json": added.files?.["package.json"],
        "pnpm-workspace.yaml": workspace,
        packages: { lib: { "package.json": withoutCheckAll } },
      },
    } as unknown as Parameters<typeof produceTemplate>[1]);

    const removedPackage = JSON.parse(removed.files?.["package.json"] as string);
    expect(removedPackage.scripts.test).toBe("vp test");
    expect(removedPackage.scripts["check-all"]).toBe(
      "vp check --continue-on-error && vp run check-packages && vp test",
    );
  });

  it("dogfoods the checks agent doc", () => {
    expect(readFileSync(new URL("../../../docs/agents/checks.md", import.meta.url), "utf8")).toBe(
      checksAgentDoc,
    );
  });

  it("dogfoods the TypeScript agent doc", () => {
    expect(
      readFileSync(new URL("../../../docs/agents/typescript.md", import.meta.url), "utf8"),
    ).toBe(typescriptAgentDoc);
  });
});
