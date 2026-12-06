import { releaseAgeExcludePackages } from "../../../../src/plugin.ts";
import { MINIMUM_RELEASE_AGE_PNPM_MINUTES } from "../../constants/minimumReleaseAge.ts";

/**
 * Vite+ prunes the root from `vp run -r check-all`, then errors when no other
 * package defines that script. This package is the stand-in so the run has a match.
 */
export const WORKSPACE_CHECKS_DIRECTORY = ".vite-plus-base/workspace-checks";

function releaseAgeHeader(
  pluginPackages?: readonly string[],
  existingExclude: readonly string[] = [],
) {
  return [
    `minimumReleaseAge: ${MINIMUM_RELEASE_AGE_PNPM_MINUTES}`,
    "minimumReleaseAgeStrict: true",
    "minimumReleaseAgeExclude:",
    ...mergeExcludeNames(existingExclude, releaseAgeExcludePackages(pluginPackages)).map(
      (name) => `  - ${yamlSingleQuote(name)}`,
    ),
  ];
}

/**
 * Existing names stay in their order. Base and plugin packages that are
 * missing are appended, base package first, then plugin packages sorted.
 */
function mergeExcludeNames(existing: readonly string[], additions: readonly string[]) {
  const seen = new Set<string>();
  const merged: string[] = [];

  for (const name of [...existing, ...additions]) {
    if (seen.has(name)) {
      continue;
    }

    seen.add(name);
    merged.push(name);
  }

  return merged;
}

function unquoteYamlScalar(value: string) {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1).replaceAll("''", "'");
  }

  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replaceAll('\\"', '"');
  }

  return trimmed;
}

export function readMinimumReleaseAgeExclude(yaml: string): string[] {
  const names: string[] = [];
  let inList = false;

  for (const line of yaml.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("minimumReleaseAgeExclude:")) {
      inList = true;
      continue;
    }

    if (!inList) {
      continue;
    }

    if (trimmed.startsWith("- ")) {
      const name = unquoteYamlScalar(trimmed.slice(2));
      if (name.length > 0) {
        names.push(name);
      }
      continue;
    }

    if (trimmed === "" || trimmed.startsWith("#")) {
      continue;
    }

    break;
  }

  return names;
}

function yamlSingleQuote(value: string) {
  return `'${value.replaceAll("'", "''")}'`;
}

export function formatMinimalPnpmWorkspaceYaml(pluginPackages?: readonly string[]) {
  return ensurePackagePaths(`${releaseAgeHeader(pluginPackages).join("\n")}\n`, [
    WORKSPACE_CHECKS_DIRECTORY,
  ]);
}

function stripReleaseAgeSettings(yaml: string) {
  let skippingExcludeList = false;

  return yaml.split("\n").filter((line) => {
    const trimmed = line.trim();

    if (
      trimmed.startsWith("minimumReleaseAge:") ||
      trimmed.startsWith("minimumReleaseAgeStrict:")
    ) {
      skippingExcludeList = false;
      return false;
    }

    if (trimmed.startsWith("minimumReleaseAgeExclude:")) {
      skippingExcludeList = true;
      return false;
    }

    if (skippingExcludeList && trimmed.startsWith("- ")) {
      return false;
    }

    skippingExcludeList = false;
    return trimmed !== "";
  });
}

export function mergePnpmWorkspaceYaml(existing: string, pluginPackages?: readonly string[]) {
  const existingExclude = readMinimumReleaseAgeExclude(existing);
  const body = stripReleaseAgeSettings(existing);
  const header = releaseAgeHeader(pluginPackages, existingExclude);

  const yaml =
    body.length === 0 ? `${header.join("\n")}\n` : `${[...header, "", ...body].join("\n")}\n`;
  return ensurePackagePaths(yaml, [WORKSPACE_CHECKS_DIRECTORY]);
}

function ensurePackagePaths(yaml: string, packagePaths: readonly string[]) {
  const lines = yaml.replace(/\n$/, "").split("\n");
  let packagesIndex = lines.findIndex((line) => line.trim() === "packages:");

  if (packagesIndex === -1) {
    if (lines.length > 0 && lines[lines.length - 1] !== "") {
      lines.push("");
    }
    lines.push("packages:");
    packagesIndex = lines.length - 1;
  }

  const present = new Set<string>();
  for (let index = packagesIndex + 1; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed.startsWith("- ")) {
      present.add(trimmed.slice(2).replace(/^['"]|['"]$/g, ""));
      continue;
    }
    if (trimmed && !lines[index].startsWith(" ") && !lines[index].startsWith("\t")) {
      break;
    }
  }

  const missing = packagePaths.filter((packagePath) => !present.has(packagePath));
  lines.splice(packagesIndex + 1, 0, ...missing.map((packagePath) => `  - ${packagePath}`));
  return `${lines.join("\n")}\n`;
}

export type CatalogPin = {
  catalog: string;
  create: boolean;
  name: string;
  version: string;
};

type KeyLine = {
  hasValue: boolean;
  indent: number;
  key: string;
};

type PinLocation = {
  catalogsEnd: number;
  catalogsHeader: number;
  defaultEnd: number;
  defaultHeader: number;
  entryIndex: number;
  namedEnd: number;
  namedHeader: number;
};

export function applyCatalogPins(yaml: string, pins: CatalogPin[] | undefined) {
  if (!pins || pins.length === 0) {
    return yaml;
  }

  return pins.reduce((current, pin) => applyCatalogPin(current, pin), yaml);
}

function applyCatalogPin(yaml: string, pin: CatalogPin) {
  const lines = splitYaml(yaml);
  const location = findPinLocation(lines, pin);

  if (location.entryIndex >= 0) {
    if (readEntryValue(lines[location.entryIndex]) === pin.version) {
      return yaml;
    }

    const next = lines.slice();
    next[location.entryIndex] = replaceEntryVersion(lines[location.entryIndex], pin.version);
    return joinYaml(next);
  }

  if (!pin.create) {
    return yaml;
  }

  return joinYaml(insertCatalogEntry(lines, pin, location));
}

function splitYaml(yaml: string) {
  const body = yaml.endsWith("\n") ? yaml.slice(0, -1) : yaml;
  return body.length === 0 ? [] : body.split("\n");
}

function joinYaml(lines: string[]) {
  return `${lines.join("\n")}\n`;
}

function findPinLocation(lines: string[], pin: CatalogPin): PinLocation {
  const location: PinLocation = {
    catalogsEnd: lines.length,
    catalogsHeader: -1,
    defaultEnd: lines.length,
    defaultHeader: -1,
    entryIndex: -1,
    namedEnd: lines.length,
    namedHeader: -1,
  };
  let section: "catalog" | "catalogs" | "none" = "none";
  let namedCatalog: string | undefined;

  for (let index = 0; index < lines.length; index += 1) {
    const parsed = keyAt(lines[index]);
    if (!parsed) {
      continue;
    }

    if (parsed.indent === 0) {
      closeOpenSections(location, section, namedCatalog, index);
      namedCatalog = undefined;
      if (parsed.key === "catalog" && !parsed.hasValue) {
        section = "catalog";
        location.defaultHeader = index;
        location.defaultEnd = lines.length;
      } else if (parsed.key === "catalogs" && !parsed.hasValue) {
        section = "catalogs";
        location.catalogsHeader = index;
        location.catalogsEnd = lines.length;
      } else {
        section = "none";
      }
      continue;
    }

    if (
      pin.catalog === "default" &&
      section === "catalog" &&
      parsed.indent === 2 &&
      parsed.hasValue
    ) {
      if (parsed.key === pin.name) {
        location.entryIndex = index;
      }
      continue;
    }

    if (pin.catalog === "default" || section !== "catalogs") {
      continue;
    }

    if (parsed.indent === 2 && !parsed.hasValue) {
      if (namedCatalog) {
        location.namedEnd = index;
      }
      namedCatalog = parsed.key === pin.catalog ? pin.catalog : undefined;
      if (namedCatalog) {
        location.namedHeader = index;
        location.namedEnd = lines.length;
      }
      continue;
    }

    if (
      namedCatalog === pin.catalog &&
      parsed.indent >= 4 &&
      parsed.hasValue &&
      parsed.key === pin.name
    ) {
      location.entryIndex = index;
    }
  }

  return location;
}

function closeOpenSections(
  location: PinLocation,
  section: "catalog" | "catalogs" | "none",
  namedCatalog: string | undefined,
  index: number,
) {
  if (section === "catalog") {
    location.defaultEnd = index;
  }
  if (section === "catalogs") {
    location.catalogsEnd = index;
  }
  if (namedCatalog) {
    location.namedEnd = index;
  }
}

function insertCatalogEntry(lines: string[], pin: CatalogPin, location: PinLocation) {
  const entry = `${pin.catalog === "default" ? "  " : "    "}${formatKey(pin.name)}: ${formatVersion(pin.version)}`;
  const next = lines.slice();

  if (pin.catalog === "default") {
    if (location.defaultHeader >= 0) {
      next.splice(insertionIndex(next, location.defaultEnd), 0, entry);
      return next;
    }

    next.push("catalog:", entry);
    return next;
  }

  if (location.namedHeader >= 0) {
    next.splice(insertionIndex(next, location.namedEnd), 0, entry);
    return next;
  }

  const namedHeader = `  ${formatKey(pin.catalog)}:`;
  if (location.catalogsHeader >= 0) {
    next.splice(insertionIndex(next, location.catalogsEnd), 0, namedHeader, entry);
    return next;
  }

  next.push("catalogs:", namedHeader, entry);
  return next;
}

function insertionIndex(lines: string[], end: number) {
  let index = end;
  while (index > 0 && lines[index - 1].trim() === "") {
    index -= 1;
  }
  return index;
}

function keyAt(line: string): KeyLine | undefined {
  const match = line.match(/^( *)(?:"([^"]+)"|'([^']+)'|([^:"'#]+))\s*:(.*)$/);
  if (!match) {
    return undefined;
  }

  return {
    hasValue: match[5].trim().length > 0,
    indent: match[1].length,
    key: (match[2] ?? match[3] ?? match[4]).trim(),
  };
}

function readEntryValue(line: string) {
  const match = line.match(/^.*?:\s*([^#]*?)(?:\s+#.*)?$/);
  return match?.[1].trim().replace(/^["']|["']$/g, "") ?? "";
}

function replaceEntryVersion(line: string, version: string) {
  const match = line.match(/^(\s*(?:"[^"]*"|'[^']*'|[^:"'#]+)\s*:\s*)(.*)$/);
  if (!match) {
    return line;
  }

  const commentIndex = match[2].search(/\s+#/);
  const rawValue = (commentIndex === -1 ? match[2] : match[2].slice(0, commentIndex)).trim();
  const comment = commentIndex === -1 ? "" : match[2].slice(commentIndex);
  return `${match[1]}${valueQuote(rawValue)}${version}${valueQuote(rawValue)}${comment}`;
}

function valueQuote(rawValue: string) {
  if (rawValue.startsWith('"')) {
    return '"';
  }
  if (rawValue.startsWith("'")) {
    return "'";
  }
  return "";
}

function formatKey(name: string) {
  return /^[A-Za-z0-9_-]+$/.test(name) ? name : `"${name}"`;
}

function formatVersion(version: string) {
  return /^[A-Za-z0-9.^~<>=|@*/+-]+$/.test(version) ? version : `"${version}"`;
}
