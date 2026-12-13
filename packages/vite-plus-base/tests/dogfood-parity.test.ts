import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { producePreset } from "bingo-stratum";
import { describe, expect, it } from "vite-plus/test";

import { base } from "../template/src/base.ts";
import {
  formatPinnedUses,
  PINNED_ACTIONS,
  type PinnedAction,
} from "../template/src/blocks/blockGitHubActionsCI/actions/pinnedActions.ts";
import { DEFAULT_RUNNER } from "../template/src/blocks/blockGitHubActionsCI/constants.ts";
import { intakeForTransition } from "../template/src/blocks/intake/intakeForTransition.ts";
import { collectConfiguredPluginPackages } from "../template/src/plugins/collect-plugin-packages.ts";
import { presetDefault } from "../template/src/presets/default.ts";
import { loadViteConfig, loadWorkspaceRegistry } from "../template/src/registry/load-registry.ts";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

type GeneratedFile = {
  relativePath: string;
  content: string;
  executable: boolean;
};

function flattenGeneratedFiles(tree: Record<string, unknown>, prefix = ""): GeneratedFile[] {
  const result: GeneratedFile[] = [];

  for (const [key, value] of Object.entries(tree)) {
    if (value === undefined || value === false) {
      continue;
    }

    const relativePath = prefix ? `${prefix}/${key}` : key;
    if (typeof value === "string") {
      result.push({ relativePath, content: value, executable: false });
      continue;
    }

    if (Array.isArray(value) && typeof value[0] === "string") {
      const metadata = value[1] as { executable?: boolean } | undefined;
      result.push({
        relativePath,
        content: value[0],
        executable: metadata?.executable === true,
      });
      continue;
    }

    if (value && typeof value === "object") {
      result.push(...flattenGeneratedFiles(value as Record<string, unknown>, relativePath));
    }
  }

  return result;
}

async function findDogfoodParityViolations(root: string): Promise<string[]> {
  const pluginPackages = await collectConfiguredPluginPackages(root);
  const rootConfig = await loadViteConfig(path.join(root, "vite.config.ts"));
  const workspaceRegistry = await loadWorkspaceRegistry(root, rootConfig);
  const files = await intakeForTransition(root);

  if (!base.prepare) {
    throw new Error("vite-plus-base bingo base has no prepare().");
  }

  const prepared = base.prepare({
    files: files as never,
    log: () => undefined,
    options: {
      directory: root,
      pluginPackages,
      workspaceRegistry,
    } as never,
    take: () => {
      throw new Error("dogfood parity check does not prompt.");
    },
  });

  const creation = producePreset(presetDefault, {
    files: files as never,
    mode: "transition",
    offline: true,
    options: prepared as never,
  });

  const generated = flattenGeneratedFiles((creation.files ?? {}) as Record<string, unknown>).sort(
    (left, right) => left.relativePath.localeCompare(right.relativePath),
  );

  // `vp run bingo` runs `vp check --fix` after writing template files, so format
  // the generated output with `vp fmt` before comparing against committed files.
  const formatDir = mkdtempSync(path.join(tmpdir(), "vite-plus-base-dogfood-parity-"));
  try {
    for (const file of generated) {
      const target = path.join(formatDir, file.relativePath);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, file.content);
    }

    execFileSync("vp", ["fmt", "--write", formatDir], { cwd: root, stdio: "pipe" });

    const violations: string[] = [];
    for (const file of generated) {
      const expected = readFileSync(path.join(formatDir, file.relativePath), "utf8");
      const actualPath = path.join(root, file.relativePath);

      if (!existsSync(actualPath)) {
        violations.push(`${file.relativePath}: missing (expected by template)`);
        continue;
      }

      const actual = readFileSync(actualPath, "utf8");
      if (actual !== expected) {
        violations.push(
          `${file.relativePath}: differs from vp run bingo output — run "vp run bingo" to sync, or update the template`,
        );
      }

      if (file.executable && process.platform !== "win32") {
        const mode = statSync(actualPath).mode;
        if ((mode & 0o111) === 0) {
          violations.push(`${file.relativePath}: expected executable permission (+x)`);
        }
      }
    }

    return violations;
  } finally {
    rmSync(formatDir, { recursive: true, force: true });
  }
}

function isPinnedAction(name: string): name is PinnedAction {
  return Object.hasOwn(PINNED_ACTIONS, name);
}

function findGitHubActionsPinViolations(relativePath: string, contents: string): string[] {
  const violations: string[] = [];
  const lines = contents.split("\n");

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;

    const runsOnMatch = /^\s*runs-on:\s*(.+?)\s*$/.exec(line);
    if (runsOnMatch) {
      const runner = runsOnMatch[1].replace(/^['"]|['"]$/g, "");
      if (runner !== DEFAULT_RUNNER) {
        violations.push(
          `${relativePath}:${lineNumber}: runs-on "${runner}" must match DEFAULT_RUNNER ("${DEFAULT_RUNNER}")`,
        );
      }
      continue;
    }

    const usesMatch = /^\s*(?:-\s*)?uses:\s*(.+?)\s*$/.exec(line);
    if (!usesMatch) {
      continue;
    }

    const rawUses = usesMatch[1];
    const unquotedUses = rawUses.replace(/^['"]|['"]$/g, "");
    if (unquotedUses.startsWith("./")) {
      continue;
    }

    const actionName = unquotedUses.split("@")[0]?.trim() ?? "";
    if (!isPinnedAction(actionName)) {
      violations.push(`${relativePath}:${lineNumber}: uses "${rawUses}" is not in PINNED_ACTIONS`);
      continue;
    }

    const expected = formatPinnedUses(actionName);
    if (rawUses !== expected) {
      violations.push(
        `${relativePath}:${lineNumber}: uses "${rawUses}" must match PINNED_ACTIONS ("${expected}")`,
      );
    }
  }

  return violations;
}

function listRepoGitHubYamlFiles(root: string): string[] {
  const files: string[] = [];
  const workflowsDir = path.join(root, ".github", "workflows");
  if (existsSync(workflowsDir)) {
    for (const entry of readdirSync(workflowsDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(?:yaml|yml)$/.test(entry.name)) {
        files.push(path.posix.join(".github", "workflows", entry.name));
      }
    }
  }

  const actionsDir = path.join(root, ".github", "actions");
  if (existsSync(actionsDir)) {
    for (const entry of readdirSync(actionsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue;
      }
      for (const filename of ["action.yaml", "action.yml"]) {
        const fullPath = path.join(actionsDir, entry.name, filename);
        if (existsSync(fullPath)) {
          files.push(path.posix.join(".github", "actions", entry.name, filename));
        }
      }
    }
  }

  return files.sort();
}

describe("dogfood parity", () => {
  it("matches every file the default preset produces in transition mode", async () => {
    const violations = await findDogfoodParityViolations(repoRoot);
    expect(violations).toEqual([]);
  }, 30_000);

  it("runs version-packages as the Changesets version script", () => {
    const release = readFileSync(path.join(repoRoot, ".github/workflows/release.yaml"), "utf8");
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    const doc = readFileSync(path.join(repoRoot, "docs/agents/changesets.md"), "utf8");

    expect(pkg.scripts["version-packages"]).toBe("vp exec changeset version && vp fmt");
    expect(release).toContain("script: vp run version-packages");
    expect(doc).toContain("script: vp run version-packages");
    expect(doc).toContain("`vp exec changeset version && vp fmt`");
  });

  it("pins every workflow and composite action under .github/ to DEFAULT_RUNNER and PINNED_ACTIONS", () => {
    const yamlFiles = listRepoGitHubYamlFiles(repoRoot);
    expect(yamlFiles).toContain(".github/workflows/ci.yaml");
    expect(yamlFiles).toContain(".github/workflows/create-e2e.yaml");

    const violations = yamlFiles.flatMap((relativePath) =>
      findGitHubActionsPinViolations(
        relativePath,
        readFileSync(path.join(repoRoot, relativePath), "utf8"),
      ),
    );
    expect(violations).toEqual([]);
  });

  it("detects drifted runners and unpinned actions in GitHub Actions YAML", () => {
    const checkoutPin = formatPinnedUses("actions/checkout");
    const drifted = [
      "jobs:",
      "  check:",
      "    runs-on: ubuntu-24.04",
      "    steps:",
      "      - uses: actions/checkout@v4",
      "      - uses: ./.github/actions/prepare",
      "      - uses: unknown/action@v1",
      "",
    ].join("\n");

    expect(findGitHubActionsPinViolations(".github/workflows/example.yaml", drifted)).toEqual([
      `.github/workflows/example.yaml:3: runs-on "ubuntu-24.04" must match DEFAULT_RUNNER ("${DEFAULT_RUNNER}")`,
      `.github/workflows/example.yaml:5: uses "actions/checkout@v4" must match PINNED_ACTIONS ("${checkoutPin}")`,
      `.github/workflows/example.yaml:7: uses "unknown/action@v1" is not in PINNED_ACTIONS`,
    ]);
  });
});
