import { base } from "../../base.ts";
import { ARCHIFY_SOURCE } from "./archifySource.ts";
import { vendoredArchifySkillFiles } from "./vendoredArchifySkills.ts";

/** Bingo option created from this block's name. Not part of the default preset. */
export const ADD_ARCHIFY_OPTION = "add-archify";

function addArchifySelected(options: object | undefined) {
  if (!options) {
    return false;
  }

  return (options as Record<string, unknown>)[ADD_ARCHIFY_OPTION] === true;
}

/**
 * Real preset production always passes `props`. The on-disk block probe calls
 * `produce` without `props` and must not read the snapshot unless Archify was
 * actually selected.
 */
function shouldWriteArchifySkills(context: object) {
  if ("props" in context) {
    return true;
  }

  const options = "options" in context ? (context.options as object | undefined) : undefined;
  return addArchifySelected(options);
}

function blockArchifyCreation() {
  return {
    files: vendoredArchifySkillFiles(),
    suggestions: [
      "Archify skills were installed under .agents/skills/archify/ and .agents/skills/archify-pr/.",
      `Archify source pin: ${ARCHIFY_SOURCE.repository} ${ARCHIFY_SOURCE.tag} (${ARCHIFY_SOURCE.sha}).`,
    ],
  };
}

export const blockArchify = base.createBlock({
  about: {
    name: "Archify",
  },
  produce(context) {
    if (!shouldWriteArchifySkills(context)) {
      return {};
    }

    return blockArchifyCreation();
  },
});
