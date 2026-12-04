export const DEVTOOLS_VERSION = "^0.9.1";

export const DEVTOOLS_PACKAGES = {
  "@vitejs/devtools": DEVTOOLS_VERSION,
  "@vitejs/devtools-vite-task": DEVTOOLS_VERSION,
} as const;

/** Forces the workspace-root dev server. Plain `vp dev` would target an app package. */
export const DEVTOOLS_TASK_COMMAND = "vp dev . --open /__devtools/";

export type PatchWorkspaceViteConfigResult =
  | { status: "patched"; source: string }
  | { status: "unchanged"; source: string }
  | { status: "skipped"; reason: string };

type Property = {
  name: string;
  nameStart: number;
  valueStart: number;
  valueEnd: number;
};

type ScannedObject = {
  closeIndex: number;
  properties: Property[];
};

const SKIPPED_REASON =
  'Root vite.config.ts does not call defineWorkspaceConfig with an object literal, so DevTools was not enabled. Add `devtools: { apply: "serve", embeddedVisibility: "passive" }` and `run.tasks.devtools` with command `vp dev . --open /__devtools/` and `cache: false`.';

export function defaultWorkspaceViteConfig(): string {
  return `import { defineWorkspaceConfig } from "@jaykingson/vite-plus-base";

export default defineWorkspaceConfig({
  devtools: {
    apply: "serve",
    embeddedVisibility: "passive",
  },
  run: {
    tasks: {
      devtools: {
        command: "${DEVTOOLS_TASK_COMMAND}",
        cache: false,
      },
    },
  },
});
`;
}

export function patchWorkspaceViteConfig(source: string): PatchWorkspaceViteConfigResult {
  if (!locateWorkspaceObject(source)) {
    return { status: "skipped", reason: SKIPPED_REASON };
  }

  let current = source;
  let changed = false;

  if (!topLevelProperty(current, "devtools")) {
    const inserted = insertTopLevelProperty(current, "devtools", devtoolsValue);
    if (!inserted) {
      return { status: "skipped", reason: SKIPPED_REASON };
    }
    current = inserted;
    changed = true;
  }

  const withTask = ensureDevtoolsTask(current);
  if (!withTask) {
    return { status: "skipped", reason: SKIPPED_REASON };
  }
  if (withTask !== current) {
    current = withTask;
    changed = true;
  }

  return changed ? { status: "patched", source: current } : { status: "unchanged", source };
}

function devtoolsValue(indent: string) {
  const inner = `${indent}  `;
  return `{\n${inner}apply: "serve",\n${inner}embeddedVisibility: "passive",\n${indent}}`;
}

function devtoolsTaskValue(indent: string) {
  const inner = `${indent}  `;
  return `{\n${inner}command: "${DEVTOOLS_TASK_COMMAND}",\n${inner}cache: false,\n${indent}}`;
}

function runValue(indent: string) {
  const inner = `${indent}  `;
  const taskIndent = `${inner}  `;
  return `{\n${inner}tasks: {\n${taskIndent}devtools: ${devtoolsTaskValue(taskIndent)},\n${inner}},\n${indent}}`;
}

function ensureDevtoolsTask(source: string): string | undefined {
  const object = locateWorkspaceObject(source);
  if (!object) {
    return undefined;
  }

  const run = object.properties.find((property) => property.name === "run");
  if (!run) {
    return insertTopLevelProperty(source, "run", runValue);
  }

  const runText = source.slice(run.valueStart, run.valueEnd).trimStart();
  if (!runText.startsWith("{")) {
    return undefined;
  }

  const runObject = scanObject(source, run.valueStart + runText.indexOf("{"));
  if (!runObject) {
    return undefined;
  }

  const tasks = runObject.properties.find((property) => property.name === "tasks");
  if (!tasks) {
    return insertProperty(source, runObject, "tasks", (indent) => {
      const taskIndent = `${indent}  `;
      return `{\n${taskIndent}devtools: ${devtoolsTaskValue(taskIndent)},\n${indent}}`;
    });
  }

  const tasksText = source.slice(tasks.valueStart, tasks.valueEnd).trimStart();
  if (!tasksText.startsWith("{")) {
    return undefined;
  }

  const tasksObject = scanObject(source, tasks.valueStart + tasksText.indexOf("{"));
  if (!tasksObject) {
    return undefined;
  }

  if (tasksObject.properties.some((property) => property.name === "devtools")) {
    return source;
  }

  return insertProperty(source, tasksObject, "devtools", devtoolsTaskValue);
}

function insertTopLevelProperty(
  source: string,
  name: string,
  value: (indent: string) => string,
): string | undefined {
  const object = locateWorkspaceObject(source);
  if (!object) {
    return undefined;
  }

  return insertProperty(source, object, name, value);
}

function topLevelProperty(source: string, name: string) {
  return locateWorkspaceObject(source)?.properties.some((property) => property.name === name);
}

function locateWorkspaceObject(source: string): ScannedObject | undefined {
  const match = /defineWorkspaceConfig\s*\(/.exec(source);
  if (!match) {
    return undefined;
  }

  let index = skipTrivia(source, match.index + match[0].length);
  if (source[index] !== "{") {
    return undefined;
  }

  return scanObject(source, index);
}

function insertProperty(
  source: string,
  object: ScannedObject,
  name: string,
  value: (indent: string) => string,
): string {
  const indent = propertyIndent(source, object);
  const propertyText = `${name}: ${value(indent)}`;
  const closeIndex = object.closeIndex;
  const before = source.slice(0, closeIndex).replace(/\s*$/, "");
  const comma = before.endsWith("{") || before.endsWith(",") ? "" : ",";
  const closeIndent = indent.slice(0, Math.max(0, indent.length - 2));

  return `${before}${comma}\n${indent}${propertyText},\n${closeIndent}${source.slice(closeIndex)}`;
}

function propertyIndent(source: string, object: ScannedObject) {
  const first = object.properties[0];
  if (first) {
    const lineStart = source.lastIndexOf("\n", first.nameStart - 1) + 1;
    const prefix = source.slice(lineStart, first.nameStart);
    if (/^\s*$/.test(prefix)) {
      return prefix;
    }
  }

  const closeLine = source.lastIndexOf("\n", object.closeIndex - 1) + 1;
  const closePrefix = source.slice(closeLine, object.closeIndex);
  if (/^\s*$/.test(closePrefix)) {
    return `${closePrefix}  `;
  }

  return "  ";
}

function scanObject(source: string, openIndex: number): ScannedObject | undefined {
  if (source[openIndex] !== "{") {
    return undefined;
  }

  const properties: Property[] = [];
  let index = openIndex + 1;

  while (index < source.length) {
    index = skipTrivia(source, index);
    if (source[index] === "}") {
      return { closeIndex: index, properties };
    }

    const name = readPropertyName(source, index);
    if (!name) {
      return undefined;
    }

    index = skipTrivia(source, name.end);
    if (source[index] !== ":") {
      return undefined;
    }

    const valueStart = skipTrivia(source, index + 1);
    const valueEnd = scanValueEnd(source, valueStart);
    if (valueEnd === undefined) {
      return undefined;
    }

    properties.push({ name: name.name, nameStart: name.start, valueStart, valueEnd });
    index = skipTrivia(source, valueEnd);
    if (source[index] === ",") {
      index += 1;
      continue;
    }
    if (source[index] === "}") {
      return { closeIndex: index, properties };
    }

    return undefined;
  }

  return undefined;
}

function readPropertyName(source: string, start: number) {
  const character = source[start];
  if (character === '"' || character === "'") {
    const end = skipQuoted(source, start);
    return { name: source.slice(start + 1, end - 1), start, end };
  }

  const match = /^[A-Za-z_$][\w$]*/.exec(source.slice(start));
  if (!match) {
    return undefined;
  }

  return { name: match[0], start, end: start + match[0].length };
}

function scanValueEnd(source: string, start: number): number | undefined {
  let index = start;
  let depth = 0;
  let started = false;

  while (index < source.length) {
    if (isTrivia(source, index)) {
      if (depth === 0 && started) {
        return index;
      }
      index = skipTrivia(source, index);
      continue;
    }

    const character = source[index];
    if ((character === "," || character === "}" || character === "]") && depth === 0) {
      return index;
    }

    if (character === '"' || character === "'" || character === "`") {
      index = skipQuoted(source, index);
      started = true;
      continue;
    }

    if (character === "{" || character === "[" || character === "(") {
      depth += 1;
    } else if (character === "}" || character === "]" || character === ")") {
      if (depth === 0) {
        return index;
      }
      depth -= 1;
    }

    started = true;
    index += 1;
  }

  return undefined;
}

function skipTrivia(source: string, start: number) {
  let index = start;

  while (index < source.length) {
    if (/\s/.test(source[index] ?? "")) {
      index += 1;
      continue;
    }
    if (source.startsWith("//", index)) {
      const newline = source.indexOf("\n", index);
      index = newline === -1 ? source.length : newline + 1;
      continue;
    }
    if (source.startsWith("/*", index)) {
      const end = source.indexOf("*/", index + 2);
      index = end === -1 ? source.length : end + 2;
      continue;
    }
    break;
  }

  return index;
}

function isTrivia(source: string, index: number) {
  return (
    /\s/.test(source[index] ?? "") ||
    source.startsWith("//", index) ||
    source.startsWith("/*", index)
  );
}

function skipQuoted(source: string, start: number) {
  const quote = source[start];
  if (!quote) {
    return start;
  }

  let index = start + 1;
  while (index < source.length) {
    if (source[index] === "\\") {
      index += 2;
      continue;
    }
    if (quote === "`" && source[index] === "$" && source[index + 1] === "{") {
      let depth = 1;
      index += 2;
      while (index < source.length && depth > 0) {
        if (source[index] === "{") {
          depth += 1;
        } else if (source[index] === "}") {
          depth -= 1;
        }
        index += 1;
      }
      continue;
    }
    if (source[index] === quote) {
      return index + 1;
    }
    index += 1;
  }

  return index;
}
