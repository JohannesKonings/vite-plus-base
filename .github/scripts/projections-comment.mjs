import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const MARKER = "<!-- projections-diff -->";
const FOOTER =
  '<sub>projection diff by <a href="https://github.com/githubnext/projections">projections</a></sub>';
const COMMENT_LIMIT = 60000;
const PROJECTION_IDS = ["typescript-public-api", "workspace-dependencies", "github-actions-jobs"];
const COUNT_KEYS = ["added", "removed", "modified"];
const NOT_APPLICABLE =
  /not defined|isn't adopted|defines no projections|nothing of|not in either|missing input|no such file|did not apply|does not apply|no `typescript` package is installed/i;

function errorText(error) {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function stdioChunk(error, key) {
  if (!(error instanceof Error) || !(key in error)) {
    return "";
  }
  const value = error[key];
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof Uint8Array) {
    return new TextDecoder().decode(value);
  }
  return "";
}

function warn(message) {
  process.stdout.write(`::warning::${String(message).replace(/\s+/g, " ").trim().slice(0, 300)}\n`);
}

function oneLine(value) {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value) {
  const text = oneLine(value);
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

function escapeHtml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function signFor(status) {
  if (status === "added") {
    return "+";
  }
  if (status === "removed") {
    return "-";
  }
  return "!";
}

function isNotApplicableMessage(message) {
  return NOT_APPLICABLE.test(message);
}

function noticesOf(document) {
  return Array.isArray(document?.notices) ? document.notices.map((notice) => String(notice)) : [];
}

function indexSide(extraction) {
  const index = new Map();
  for (const item of extraction?.entities ?? []) {
    if (item?.id) {
      index.set(item.id, item);
    }
  }
  for (const item of extraction?.relationships ?? []) {
    if (item?.id) {
      index.set(item.id, item);
    }
  }
  return index;
}

function lookupItem(change, document) {
  const before = indexSide(document?.before?.extraction);
  const after = indexSide(document?.after?.extraction);
  if (change.status === "removed") {
    return before.get(change.id) ?? after.get(change.id);
  }
  return after.get(change.id) ?? before.get(change.id);
}

function changeRows(document, changes) {
  return changes.map((change) => {
    const item = lookupItem(change, document);
    const kind =
      oneLine(item?.kind) || (change.collection === "relationships" ? "relationship" : "entity");
    const name =
      change.collection === "entities"
        ? oneLine(item?.label) || oneLine(change.id) || "(unnamed)"
        : oneLine(change.id) || "(unnamed)";
    return {
      sign: signFor(change.status),
      kind,
      name,
      label: oneLine(change.status) || "modified",
      note: oneLine(change.summary),
    };
  });
}

function formatRows(rows) {
  const sorted = [...rows].sort((left, right) => {
    const kind = left.kind.localeCompare(right.kind);
    if (kind !== 0) {
      return kind;
    }
    const name = left.name.localeCompare(right.name);
    if (name !== 0) {
      return name;
    }
    return left.label.localeCompare(right.label);
  });
  const kindWidth = Math.max(...sorted.map((row) => row.kind.length));
  const nameWidth = Math.max(...sorted.map((row) => row.name.length));
  const lines = [];
  for (const row of sorted) {
    lines.push(
      `${row.sign} ${row.kind.padEnd(kindWidth)}  ${row.name.padEnd(nameWidth)} [${row.label}]`,
    );
    if (row.note) {
      lines.push(`  ${row.note}`);
    }
  }
  return lines;
}

function countPhrase(rows) {
  const counts = Object.fromEntries(COUNT_KEYS.map((key) => [key, 0]));
  for (const row of rows) {
    if (counts[row.label] !== undefined) {
      counts[row.label] += 1;
    }
  }
  return COUNT_KEYS.flatMap((key) => (counts[key] > 0 ? [`${counts[key]} ${key}`] : [])).join(", ");
}

function phraseFor(described) {
  if (described.kind === "changed") {
    return countPhrase(described.rows);
  }
  if (described.kind === "not-applicable") {
    return "not applicable";
  }
  if (described.kind === "unavailable") {
    return "unavailable";
  }
  return "no changes";
}

export function describeProjection(report) {
  const id = oneLine(report?.id) || "projection";
  const errorMessage = oneLine(report?.error);
  if (errorMessage) {
    return {
      id,
      kind: isNotApplicableMessage(errorMessage) ? "not-applicable" : "unavailable",
      reason: errorMessage,
      rows: [],
    };
  }

  const document = report?.document;
  if (!document || document.format === "projections.error") {
    const message = oneLine(
      document?.error?.message || document?.error || "empty projections output",
    );
    return {
      id,
      kind: isNotApplicableMessage(message) ? "not-applicable" : "unavailable",
      reason: message,
      rows: [],
    };
  }

  const changes = (document.comparison?.changes ?? []).filter((change) =>
    COUNT_KEYS.includes(change.status),
  );
  if (changes.length === 0) {
    const note = noticesOf(document).join(" ");
    const absent =
      document.before?.extraction?.presence === "absent" &&
      document.after?.extraction?.presence === "absent";
    if (absent || isNotApplicableMessage(note)) {
      return {
        id,
        kind: "not-applicable",
        reason: oneLine(note) || "not in either revision",
        rows: [],
      };
    }
    return { id, kind: "unchanged", reason: "", rows: [] };
  }

  return {
    id,
    kind: "changed",
    reason: "",
    rows: changeRows(document, changes),
    notices: noticesOf(document),
  };
}

function summaryLine(described) {
  return `projections: ${described.map((item) => `${item.id} ${phraseFor(item)}`).join("; ")}`;
}

function sectionLines(item) {
  if (item.kind === "changed") {
    const notes = (item.notices ?? []).map((notice) => clip(notice)).filter(Boolean);
    return [
      `### ${item.id}`,
      ...notes.map((notice) => `note: ${notice}`),
      ...formatRows(item.rows),
    ];
  }
  if (item.kind === "not-applicable" || item.kind === "unavailable") {
    const reason = clip(item.reason);
    return [`### ${item.id}`, reason ? `${phraseFor(item)}: ${reason}` : phraseFor(item)];
  }
  return [`### ${item.id}`, "no changes"];
}

function fence(lines) {
  const body = lines.join("\n");
  let ticks = "```";
  while (body.includes(ticks)) {
    ticks += "`";
  }
  return `${ticks}diff\n${body}\n${ticks}`;
}

function commentBody(summary, sections, truncated) {
  const lines = sections.flat();
  if (truncated) {
    lines.push("", "… truncated — run `projections compare` locally for the full diff.");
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

export function hasProjectionChanges(reports) {
  return reports
    .map((report) => describeProjection(report))
    .some((item) => item.kind === "changed");
}

export function renderProjectionsComment(reports) {
  const described = (Array.isArray(reports) ? reports : []).map((report) =>
    describeProjection(report),
  );
  const summary = summaryLine(described);
  if (!described.some((item) => item.kind === "changed")) {
    return [MARKER, "", summary, "", "_No added, removed, or modified items._", ""].join("\n");
  }

  let sections = described.map((item) => sectionLines(item));
  let body = commentBody(summary, sections, false);
  while (sections.length > 0 && body.length > COMMENT_LIMIT) {
    sections = sections.slice(0, -1);
    body = commentBody(summary, sections, true);
  }
  return body;
}

function linuxArch() {
  if (process.arch === "x64") {
    return "amd64";
  }
  if (process.arch === "arm64") {
    return "arm64";
  }
  return "";
}

function pinnedDigest(arch) {
  const value =
    arch === "amd64" ? process.env.PROJECTIONS_SHA256_AMD64 : process.env.PROJECTIONS_SHA256_ARM64;
  return String(value ?? "")
    .trim()
    .toLowerCase();
}

function fileDigest(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

function releaseDigest(file) {
  const match = readFileSync(file, "utf8").match(/^([0-9a-f]{64})\b/i);
  return match ? match[1].toLowerCase() : "";
}

function verifyAttestation(binary) {
  try {
    execFileSync("gh", ["attestation", "verify", binary, "--repo", "githubnext/projections"], {
      stdio: "pipe",
    });
    process.stdout.write("projections: attestation verified\n");
  } catch (error) {
    warn(
      `projections: attestation verify failed; the pinned sha256 matched, so the binary still runs: ${errorText(error)}`,
    );
  }
}

function installProjections(version) {
  const arch = linuxArch();
  if (!arch) {
    warn(`projections: unsupported runner arch ${process.arch}; skipping`);
    return "";
  }

  const expected = pinnedDigest(arch);
  if (!/^[0-9a-f]{64}$/.test(expected)) {
    warn(`projections: missing pinned sha256 for linux-${arch}; skipping`);
    return "";
  }

  const asset = `gh-projections-linux-${arch}`;
  const base = `https://github.com/githubnext/projections/releases/download/${version}`;
  const dir = mkdtempSync(join(tmpdir(), "projections-"));
  const binary = join(dir, asset);
  const checksumFile = join(dir, `${asset}.sha256`);
  execFileSync(
    "curl",
    ["-fsSL", "--retry", "3", "--retry-delay", "2", "-o", binary, `${base}/${asset}`],
    {
      stdio: "inherit",
    },
  );
  execFileSync(
    "curl",
    ["-fsSL", "--retry", "3", "--retry-delay", "2", "-o", checksumFile, `${base}/${asset}.sha256`],
    { stdio: "inherit" },
  );

  const published = releaseDigest(checksumFile);
  const actual = fileDigest(binary);
  if (published !== expected || actual !== expected) {
    warn(
      `projections: sha256 mismatch for ${asset} (pinned ${expected}, release file ${published || "unreadable"}, download ${actual}); skipping`,
    );
    return "";
  }

  chmodSync(binary, 0o755);
  verifyAttestation(binary);
  return binary;
}

function gh(args) {
  return execFileSync("gh", args, { encoding: "utf8" });
}

function postComment(body) {
  const repo = process.env.REPO;
  const pr = process.env.PR;
  const bodyFile = join(tmpdir(), `projections-comment-${pr}.md`);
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
    process.stdout.write("no projection changes and no prior comment — staying quiet\n");
    return;
  }

  gh(["api", "-X", "POST", `repos/${repo}/issues/${pr}/comments`, "-F", `body=@${bodyFile}`]);
  process.stdout.write("created comment\n");
}

function compareOne(binary, id, base, head) {
  let stdout = "";
  let stderr = "";
  try {
    stdout = execFileSync(
      binary,
      ["compare", `${base}...${head}`, "-p", id, "--definition", "head", "--json"],
      { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
    );
  } catch (error) {
    stdout = stdioChunk(error, "stdout");
    stderr = stdioChunk(error, "stderr") || errorText(error);
  }

  const trimmed = stdout.trim();
  if (trimmed) {
    try {
      const document = JSON.parse(trimmed);
      if (document.format === "projections.comparison") {
        return { id, document, error: "" };
      }
      if (document.format === "projections.error") {
        const message = oneLine(
          [document.error?.message, stderr].filter(Boolean).join(" ") ||
            "projections compare failed",
        );
        warn(`projections ${id}: ${message}`);
        return { id, document: null, error: message };
      }
    } catch (error) {
      warn(`projections ${id}: JSON parse failed: ${errorText(error)}`);
      return { id, document: null, error: oneLine(stderr) || errorText(error) };
    }
  }

  const message = oneLine(stderr) || "projections compare failed";
  warn(`projections ${id}: ${message}`);
  return { id, document: null, error: message };
}

function run() {
  const version = process.env.PROJECTIONS_VERSION;
  const commit = process.env.PROJECTIONS_COMMIT;
  const base = process.env.BASE_SHA;
  const head = process.env.HEAD_SHA;
  if (!version || !base || !head || !process.env.REPO || !process.env.PR) {
    warn("projections: missing pull request context; skipping");
    return;
  }

  process.stdout.write(`projections ${version} (${commit ?? "unpinned"})\n`);
  const binary = installProjections(version);
  if (!binary) {
    return;
  }

  try {
    execFileSync("git", ["fetch", "--no-tags", "--force", "origin", base, head], {
      stdio: "ignore",
    });
  } catch {
    process.stdout.write("projections: git fetch of the pull request commits failed; continuing\n");
  }

  const reports = PROJECTION_IDS.map((id) => compareOne(binary, id, base, head));
  try {
    postComment(renderProjectionsComment(reports));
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
