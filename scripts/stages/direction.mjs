import { checkCut } from "../scene/check.mjs";
import { commonValues, conceptText, fillBrief } from "../scene/briefs.mjs";

const peakOf = (run) => {
  try {
    return run.path(`frames/peak-${run.json("pick.json").conceptId}.png`);
  } catch {
    return run.path("frames/peaks.jpg");
  }
};

/** A director agent writes shots.json for the draft cut. */
export default function direction(cut) {
  return {
    id: "direction",
    kind: "agent",
    version: 1,
    inputs: () => ["script.json", `${cut.voice}/timing.json`, "style.json", "brief.json", "ledger.json", "pick.json", "frames/hook.png", "frames/end.png"],
    outputs: () => [cut.shots],
    tasks: (run) => [
      {
        id: "direct",
        tier: "best",
        out: [cut.shots],
        brief: fillBrief("direction", {
          ...commonValues(run, cut),
          out: run.path(cut.shots),
          concept: conceptText(run),
          hook: run.path("frames/hook.png"),
          end: run.path("frames/end.png"),
          peak: peakOf(run),
        }),
      },
    ],
    gate: (run) => checkCut(run, cut),
  };
}
