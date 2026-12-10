import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vite-plus/test";

import {
  createProjectionsWorkflow,
  readProjectionsCommentScript,
  readProjectionsConfig,
} from "../template/src/blocks/blockGitHubActionsCI/workflows/createProjectionsWorkflow.ts";

const scriptPath = new URL(
  "../template/src/blocks/blockGitHubActionsCI/workflows/projections-comment.mjs",
  import.meta.url,
);

function render(reports: unknown) {
  return execFileSync(process.execPath, ["--input-type=module", "-e", renderProgram], {
    encoding: "utf8",
    env: {
      ...process.env,
      FIXTURE: JSON.stringify(reports),
      SCRIPT: scriptPath.href,
    },
  });
}

const renderProgram = `const mod = await import(process.env.SCRIPT);
process.stdout.write(mod.renderProjectionsComment(JSON.parse(process.env.FIXTURE)));`;

function entity(id: string, label: string, kind: string) {
  return { id, label, kind };
}

describe("projections comment", () => {
  it("collapses each projection under one summary line", () => {
    const comment = render([
      {
        id: "typescript-public-api",
        document: {
          format: "projections.comparison",
          before: {
            extraction: {
              presence: "present",
              entities: [entity("export:legacyAuth", "legacyAuth", "export")],
              relationships: [],
            },
          },
          after: {
            extraction: {
              presence: "present",
              entities: [
                entity("export:refreshToken", "refreshToken", "export"),
                entity("export:validateToken", "validateToken", "export"),
              ],
              relationships: [],
            },
          },
          comparison: {
            changes: [
              {
                id: "export:validateToken",
                collection: "entities",
                status: "modified",
                summary: "parameter added",
              },
              { id: "export:refreshToken", collection: "entities", status: "added" },
              { id: "export:legacyAuth", collection: "entities", status: "removed" },
            ],
          },
        },
      },
      {
        id: "workspace-dependencies",
        document: {
          format: "projections.comparison",
          before: { extraction: { presence: "present", entities: [], relationships: [] } },
          after: { extraction: { presence: "present", entities: [], relationships: [] } },
          comparison: { changes: [] },
        },
      },
      {
        id: "github-actions-jobs",
        error:
          "Projection github-actions-jobs is not defined at the base or the head revision, the working tree or HEAD",
      },
    ]);

    expect(comment).toBe(`<!-- projections-diff -->

<details>
<summary>projections: typescript-public-api 1 added, 1 removed, 1 modified; workspace-dependencies no changes; github-actions-jobs not applicable</summary>

\`\`\`diff
### typescript-public-api
- export  legacyAuth    [removed]
+ export  refreshToken  [added]
! export  validateToken [modified]
  parameter added
### workspace-dependencies
no changes
### github-actions-jobs
not applicable: Projection github-actions-jobs is not defined at the base or the head revision, the working tree or HEAD
\`\`\`

<sub>projection diff by <a href="https://github.com/githubnext/projections">projections</a></sub>
</details>
`);
    expect(comment.match(/<details>/g)).toHaveLength(1);
  });

  it("treats a missing TypeScript install as not applicable", () => {
    const comment = render([
      {
        id: "typescript-public-api",
        error:
          "Extractor typescript-public-api exited with exit status: 1 No `typescript` package is installed there.",
      },
    ]);

    expect(comment).toContain("typescript-public-api not applicable");
    expect(comment).not.toContain("<details>");
  });

  it("leaves a quiet summary when nothing changed", () => {
    const comment = render([
      {
        id: "typescript-public-api",
        document: {
          format: "projections.comparison",
          before: { extraction: { presence: "absent" } },
          after: { extraction: { presence: "absent" } },
          comparison: { changes: [] },
          notices: ["ci.yaml is missing at both revisions, so there is nothing of it to compare."],
        },
      },
      {
        id: "workspace-dependencies",
        document: {
          format: "projections.comparison",
          before: { extraction: { presence: "present" } },
          after: { extraction: { presence: "present" } },
          comparison: {
            changes: [{ id: "package:left", status: "unchanged", collection: "entities" }],
          },
        },
      },
      { id: "github-actions-jobs", error: "extractor blew up" },
    ]);

    expect(comment).toContain(
      "projections: typescript-public-api not applicable; workspace-dependencies no changes; github-actions-jobs unavailable",
    );
    expect(comment).toContain("_No added, removed, or modified items._");
    expect(comment).not.toContain("<details>");
  });

  it("reads the script and definitions when bingo is loaded from dist/", () => {
    const bundledModule = pathToFileURL(
      join(new URL("..", import.meta.url).pathname, "dist", "run-bundle.mjs"),
    ).href;
    expect(readProjectionsCommentScript(bundledModule)).toBe(readFileSync(scriptPath, "utf8"));
    expect(readProjectionsConfig("github-actions-jobs", bundledModule)).toContain(
      '".github/workflows/ci.yaml"',
    );
  });

  it("matches the script, definitions, and workflow this repo commits", () => {
    const committed = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
    expect(committed("../../../.github/scripts/projections-comment.mjs")).toBe(
      readFileSync(scriptPath, "utf8"),
    );
    expect(committed("../../../.github/projections/typescript-public-api.json")).toBe(
      readProjectionsConfig("typescript-public-api"),
    );
    expect(committed("../../../.github/projections/workspace-dependencies.json")).toBe(
      readProjectionsConfig("workspace-dependencies"),
    );
    expect(committed("../../../.github/projections/github-actions-jobs.json")).toBe(
      readProjectionsConfig("github-actions-jobs"),
    );
    expect(committed("../../../.github/workflows/projections.yaml")).toBe(
      createProjectionsWorkflow(),
    );
  });
});
