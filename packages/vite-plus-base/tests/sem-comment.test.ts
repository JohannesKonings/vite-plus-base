import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vite-plus/test";

import { readSemCommentScript } from "../template/src/blocks/blockGitHubActionsCI/workflows/createSemWorkflow.ts";

const scriptPath = new URL(
  "../template/src/blocks/blockGitHubActionsCI/workflows/sem-comment.mjs",
  import.meta.url,
);

function render(diff: unknown) {
  return execFileSync(process.execPath, ["--input-type=module", "-e", renderProgram], {
    encoding: "utf8",
    env: {
      ...process.env,
      FIXTURE: JSON.stringify(diff),
      SCRIPT: scriptPath.href,
    },
  });
}

const renderProgram = `const mod = await import(process.env.SCRIPT);
process.stdout.write(mod.renderSemComment(JSON.parse(process.env.FIXTURE)));`;

describe("sem comment", () => {
  it("keeps a summary visible and collapses each file into a diff fence", () => {
    const comment = render({
      summary: {
        added: 1,
        modified: 2,
        deleted: 1,
        moved: 0,
        renamed: 0,
        reordered: 0,
        binary: 0,
        orphan: 0,
        fileCount: 2,
        total: 4,
      },
      changes: [
        {
          changeType: "modified",
          entityType: "property",
          entityName: "timeout",
          filePath: "src/config.json",
          beforeContent: '"timeout": 5',
          afterContent: '"timeout": 20',
        },
        {
          changeType: "added",
          entityType: "function",
          entityName: "refreshToken",
          filePath: "src/auth.ts",
          beforeContent: null,
          afterContent: "function refreshToken() {}",
        },
        {
          changeType: "modified",
          entityType: "function",
          entityName: "validateToken",
          filePath: "src/auth.ts",
          beforeContent: "function validateToken() { return 1 }",
          afterContent: "function validateToken() { return 2 }",
        },
        {
          changeType: "deleted",
          entityType: "function",
          entityName: "legacyAuth",
          filePath: "src/auth.ts",
        },
      ],
      binaryChanges: [],
    });

    expect(comment).toBe(`<!-- sem-entity-diff -->

## ⊕ Entity-level changes

**1 added, 2 modified, 1 deleted across 2 files**

<details>
<summary>src/auth.ts</summary>

\`\`\`diff
+ function refreshToken [added]
! function validateToken [modified]
- function legacyAuth [deleted]
\`\`\`

</details>

<details>
<summary>src/config.json</summary>

\`\`\`diff
! property timeout [modified]
-   5
+   20
\`\`\`

</details>

<sub>⊕ entity-level diff by <a href="https://github.com/Ataraxy-Labs/sem">sem</a></sub>
`);
  });

  it("leaves a quiet summary when sem reports no entities", () => {
    const comment = render({
      summary: { added: 0, modified: 0, deleted: 0, fileCount: 0, total: 0 },
      changes: [],
      binaryChanges: [],
    });

    expect(comment).toContain("**No entity-level changes**");
    expect(comment).not.toContain("<details>");
  });

  it("reads the script when bingo is loaded from dist/", () => {
    const bundledModule = pathToFileURL(
      join(new URL("..", import.meta.url).pathname, "dist", "run-bundle.mjs"),
    ).href;
    expect(readSemCommentScript(bundledModule)).toBe(readFileSync(scriptPath, "utf8"));
  });

  it("matches the script this repo commits", () => {
    const committed = readFileSync(
      new URL("../../../.github/scripts/sem-comment.mjs", import.meta.url),
      "utf8",
    );
    expect(committed).toBe(readFileSync(scriptPath, "utf8"));
  });
});
