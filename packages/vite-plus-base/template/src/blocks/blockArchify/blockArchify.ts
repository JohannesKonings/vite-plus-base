import { z } from "zod";

import { base } from "../../base.ts";
import { intakeWorkspaceBingo } from "../intake/intakeWorkspaceBingo.ts";
import { ARCHIFY_SOURCE } from "./archifySource.ts";
import { archifySkillFiles } from "./fetchArchifySkills.ts";

function blockArchifyCreation() {
  return {
    files: archifySkillFiles(),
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
  props: {
    enabled: z.boolean().optional(),
  },
  intake({ files }) {
    if (!intakeWorkspaceBingo(files)?.blockArchify) {
      return undefined;
    }

    return { enabled: true };
  },
  produce({ props }) {
    if (!props?.enabled) {
      return {};
    }

    return blockArchifyCreation();
  },
});
