import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MARKER = "<!-- sem-entity-diff -->";
const FOOTER =
  '<sub>⊕ entity-level diff by <a href="https://github.com/Ataraxy-Labs/sem">sem</a></sub>';
const COMMENT_LIMIT = 60000;
const VALUE_TYPES = new Set(["property", "object", "array", "array_item", "key", "value"]);
const SUMMARY_KEYS = ["added", "modified", "deleted", "moved", "renamed", "reordered", "binary"];

function errorText(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function warn(message) {
  process.stdout.write(`::warning::${String(message).slice(0, 300)}\n`);
}

function oneLine(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value) {
  const text = oneLine(value);
  return text.length > 160 ? `${text.slice(0, 157)}...` : text;
}

function displayValue(content) {
  const text = String(content ?? "").trim();
  if (!text) {
    return "";
  }

  const jsonProperty = text.match(/^"(?:\\.|[^"\\])*"\s*:\s*([\s\S]*)$/);
  if (jsonProperty) {
    return jsonProperty[1].trim();
  }

  if (!text.includes("\n")) {
    const yamlProperty = text.match(/^[^:\n]+:\s*([\s\S]*)$/);
    if (yamlProperty) {
      return yamlProperty[1].trim();
    }
  }

  return text;
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function signFor(changeType) {
  if (changeType === "added") {
    return "+";
  }
  if (changeType === "deleted") {
    return "-";
  }
  return "!";
}

function entityName(change) {
  const name = oneLine(change.entityName) || "(unnamed)";
  const previous = oneLine(change.oldEntityName);
  if (previous && previous !== name) {
    return `${previous} → ${name}`;
  }
  return name;
}

function entityRow(change) {
  return {
    sign: signFor(change.changeType),
    type: oneLine(change.entityType) || "entity",
    name: entityName(change),
    label: oneLine(change.changeType) || "modified",
    values: valueLines(change),
  };
}

function valueLines(change) {
  if (change.changeType !== "modified" || !VALUE_TYPES.has(change.entityType)) {
    return [];
  }

  const previous = clip(displayValue(change.beforeContent));
  const next = clip(displayValue(change.afterContent));
  if (!previous && !next) {
    return [];
  }
  if (previous === next) {
    return [];
  }

  return [`-   ${previous}`, `+   ${next}`];
}

function binaryRow(change) {
  const status = oneLine(change.fileStatus) || "modified";
  return {
    sign: signFor(status),
    type: "binary",
    name: oneLine(change.filePath || change.oldFilePath) || "(unknown)",
    label: status,
    values: [],
  };
}

function formatRows(rows) {
  const typeWidth = Math.max(...rows.map((row) => row.type.length));
  const nameWidth = Math.max(...rows.map((row) => row.name.length));
  const lines = [];
  for (const row of rows) {
    lines.push(
      `${row.sign} ${row.type.padEnd(typeWidth)}  ${row.name.padEnd(nameWidth)} [${row.label}]`,
    );
    lines.push(...row.values);
  }
  return lines;
}

function summaryLine(summary, fileCount) {
  const counts = summary ?? {};
  const parts = SUMMARY_KEYS.flatMap((key) => {
    const count = Number(counts[key] ?? 0);
    return count > 0 ? [`${count} ${key}`] : [];
  });
  if (parts.length === 0) {
    return "No entity-level changes";
  }

  const files = Number(fileCount ?? counts.fileCount ?? 0);
  const fileLabel = files === 1 ? "1 file" : `${files} files`;
  const orphans = Number(counts.orphan ?? 0);
  const orphanLabel = orphans > 0 ? ` (${orphans} orphan${orphans === 1 ? "" : "s"})` : "";
  return `${parts.join(", ")} across ${fileLabel}${orphanLabel}`;
}

function fence(lines) {
  const body = lines.join("\n");
  let ticks = "```";
  while (body.includes(ticks)) {
    ticks += "`";
  }
  return `${ticks}diff\n${body}\n${ticks}`;
}

function groupFiles(diff) {
  const files = new Map();
  const ensure = (filePath) => {
    const key = oneLine(filePath) || "(unknown)";
    if (!files.has(key)) {
      files.set(key, []);
    }
    return files.get(key);
  };

  for (const change of diff.changes ?? []) {
    ensure(change.filePath).push(entityRow(change));
  }

  for (const change of diff.binaryChanges ?? []) {
    ensure(change.filePath).push(binaryRow(change));
  }

  return [...files.entries()].sort((left, right) => left[0].localeCompare(right[0]));
}

function diffSections(files) {
  return files.map(([filePath, rows]) => [`### ${filePath}`, ...formatRows(rows)]);
}

export function hasEntityChanges(diff) {
  return (diff.changes?.length ?? 0) + (diff.binaryChanges?.length ?? 0) > 0;
}

function commentBody(summary, sections, truncated) {
  const lines = sections.flat();
  if (truncated) {
    lines.push("", "… truncated — run `sem diff` locally for the full diff.");
  }
  return [
    MARKER,
    "",
    "<details>",
    `<summary>${escapeHtml(summary)}</summary>`,
    "",
    fence(lines),
    "",
    FOOTER,
    "</details>",
    "",
  ].join("\n");
}

export function renderSemComment(diff) {
  const files = groupFiles(diff);
  const summary = `sem: ${summaryLine(diff.summary, diff.summary?.fileCount || files.length)}`;
  if (!hasEntityChanges(diff)) {
    return [
      MARKER,
      "",
      summary,
      "",
      "_No functions, classes, or methods changed (formatting, comments, or non-code files only)._",
      "",
    ].join("\n");
  }

  let sections = diffSections(files);
  let body = commentBody(summary, sections, false);
  while (sections.length > 0 && body.length > COMMENT_LIMIT) {
    sections = sections.slice(0, -1);
    body = commentBody(summary, sections, true);
  }
  return body;
}

function installSem(version) {
  const arch = process.arch === "x64" ? "x86_64" : process.arch === "arm64" ? "arm64" : "";
  if (!arch) {
    warn(`sem: unsupported runner arch ${process.arch}; skipping`);
    return "";
  }

  const url = `https://github.com/Ataraxy-Labs/sem/releases/download/${version}/sem-linux-${arch}.tar.gz`;
  const dir = mkdtempSync(join(tmpdir(), "sem-"));
  const archive = join(dir, "sem.tar.gz");
  execFileSync("curl", ["-fsSL", "--retry", "3", "--retry-delay", "2", "-o", archive, url], {
    stdio: "inherit",
  });
  execFileSync("tar", ["-xz", "-C", dir, "-f", archive], { stdio: "inherit" });
  const binary = join(dir, "sem");
  if (!existsSync(binary)) {
    warn("sem: archive did not contain a sem binary; skipping");
    return "";
  }
  chmodSync(binary, 0o755);
  return binary;
}

function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8" });
}

function postComment(body) {
  const repo = process.env.REPO;
  const pr = process.env.PR;
  const bodyFile = join(tmpdir(), `sem-comment-${pr}.md`);
  writeFileSync(bodyFile, body);
  const listed = gh(["api", "--paginate", `repos/${repo}/issues/${pr}/comments`]);
  const comments = listed.trim() ? JSON.parse(listed) : [];
  const existing = comments.find((comment) => String(comment.body ?? "").startsWith(MARKER));

  if (existing) {
    gh([
      "api",
      "-X",
      "PATCH",
      `repos/${repo}/issues/comments/${existing.id}`,
      "-F",
      `body=@${bodyFile}`,
    ]);
    process.stdout.write(`updated comment ${existing.id}\n`);
    return;
  }

  if (!body.includes("<details>")) {
    process.stdout.write("no entity changes and no prior comment — staying quiet\n");
    return;
  }

  gh(["api", "-X", "POST", `repos/${repo}/issues/${pr}/comments`, "-F", `body=@${bodyFile}`]);
  process.stdout.write("created comment\n");
}

function run() {
  const version = process.env.SEM_VERSION;
  const commit = process.env.SEM_COMMIT;
  const base = process.env.BASE_SHA;
  const head = process.env.HEAD_SHA;
  if (!version || !base || !head || !process.env.REPO || !process.env.PR) {
    warn("sem: missing pull request context; skipping");
    return;
  }

  process.stdout.write(`sem ${version} (${commit ?? "unpinned"})\n`);
  const binary = installSem(version);
  if (!binary) {
    return;
  }

  try {
    execFileSync("git", ["fetch", "--no-tags", "--force", "origin", base, head], {
      stdio: "ignore",
    });
  } catch {
    process.stdout.write("sem: git fetch of the pull request commits failed; continuing\n");
  }

  let jsonText = "";
  try {
    jsonText = execFileSync(binary, ["diff", "--from", base, "--to", head, "--format", "json"], {
      encoding: "utf8",
    });
  } catch (error) {
    const stderr =
      error instanceof Error && "stderr" in error ? String(error.stderr) : errorText(error);
    warn(`sem diff failed (not blocking the PR): ${stderr}`);
    return;
  }

  let diff;
  try {
    diff = JSON.parse(jsonText);
  } catch (error) {
    warn(`sem diff JSON parse failed (not blocking the PR): ${errorText(error)}`);
    return;
  }

  try {
    postComment(renderSemComment(diff));
  } catch (error) {
    warn(`could not update PR comment (token may lack pull-requests: write): ${errorText(error)}`);
  }
}

function invokedDirectly() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(entry).href;
}

if (invokedDirectly()) {
  try {
    run();
  } catch (error) {
    warn(error instanceof Error ? error.message : error);
  }
}
