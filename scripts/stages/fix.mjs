import { previousCut } from "../run/cuts.mjs";
import { checkCut } from "../scene/check.mjs";
import { commonValues, fillBrief } from "../scene/briefs.mjs";

/** The director redoes one shot of the previous cut. Code keeps every other shot as it was. */
export default function fix(cut) {
  const request = `${cut.dir}/fix.json`;
  const before = (run) => previousCut(run, cut.id).shots;
  const lookup = (shots) => new Map(shots.map((s) => [s.id, s]));

  return {
    id: `fix:${cut.id.replace("fix-", "")}`,
    kind: "agent",
    version: 1,
    inputs: (run) => [before(run), request, "script.json", `${cut.voice}/timing.json`, "style.json", "ledger.json"],
    outputs: () => [cut.shots],
    tasks: (run) => {
      const ask = run.json(request);
      return [
        {
          id: "fix",
          tier: "best",
          out: [cut.shots],
          brief: fillBrief("fix", {
            ...commonValues(run, cut),
            out: run.path(cut.shots),
            previous: run.path(before(run)),
            request: run.path(request),
            shot: ask.shot,
            from: ask.from,
            to: ask.to,
            instruction: ask.instruction,
          }),
        },
      ];
    },
    // Whatever the agent did to the other shots is undone here, so only the asked shot can differ.
    run(run) {
      if (!run.exists(cut.shots)) return;
      const old = run.json(before(run));
      const asked = run.json(request).shot;
      let mine;
      try {
        mine = run.json(cut.shots);
      } catch {
        return; // the gate reports it
      }
      if (!Array.isArray(mine.shots)) return;
      const edited = lookup(mine.shots).get(asked);
      if (!edited) return;
      run.write(cut.shots, { ...old, shots: old.shots.map((s) => (s.id === asked ? edited : s)) });
    },
    gate(run) {
      const asked = run.json(request).shot;
      const old = lookup(run.json(before(run)).shots).get(asked);
      let reasons;
      try {
        reasons = checkCut(run, cut);
      } catch (e) {
        reasons = [`${cut.shots} is not usable: ${e.message}`];
      }
      if (reasons.length) return reasons;
      const now = run.json(cut.shots).shots.find((s) => s.id === asked);
      if (!now) return [`${cut.shots} has no shot ${asked}`];
      if (JSON.stringify(now.lines) !== JSON.stringify(old.lines)) return [`${asked}: its lines changed, they must stay ${JSON.stringify(old.lines)} so the shot keeps its place`];
      if (JSON.stringify(now) === JSON.stringify(old)) return [`${asked}: unchanged, but the user asked "${run.json(request).instruction}"`];
      return [];
    },
  };
}
