import { fileURLToPath } from "node:url";
import { checkScreen } from "../gates/screen.mjs";
import { checkCut } from "../scene/check.mjs";
import { commonValues, fillBrief } from "../scene/briefs.mjs";

const SCREEN = fileURLToPath(new URL("../gates/screen.mjs", import.meta.url));

/** The one revision round: the director applies every critique note and writes the final cut's shots. */
export default function revise(cut) {
  const draft = "cuts/draft/shots.json";
  return {
    id: "revise",
    kind: "agent",
    version: 1,
    inputs: () => [draft, "critique.json", "script.json", `${cut.voice}/timing.json`, "style.json", "ledger.json"],
    outputs: () => [cut.shots],
    tasks: (run) => [
      {
        id: "revise",
        tier: "best",
        out: [cut.shots],
        brief: fillBrief("revise", { ...commonValues(run, cut), draft: run.path(draft), critique: run.path("critique.json"), out: run.path(cut.shots), screen: SCREEN }),
      },
    ],
    gate(run) {
      const reasons = [...checkCut(run, cut)];
      if (!reasons.length) reasons.push(...checkScreen(run, cut));
      if (reasons.length) return reasons;
      const before = new Map(run.json(draft).shots.map((s) => [s.id, JSON.stringify(s)]));
      const after = new Map(run.json(cut.shots).shots.map((s) => [s.id, JSON.stringify(s)]));
      return run.json("critique.json").notes.filter((n) => before.get(n.shot) === after.get(n.shot)).map((n) => `${n.shot}: unchanged, but the critic said "${n.problem}"`);
    },
  };
}
