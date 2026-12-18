// An agent runs this on shots.json before it finishes: node check.mjs <run dir> <cut id>
import { fileURLToPath } from "node:url";
import { cut as findCut } from "../run/cuts.mjs";
import { openRun } from "../run/store.mjs";
import { directionProblems } from "./directing.mjs";

export function checkCut(run, cut) {
  const ledger = run.exists("ledger.json") ? run.json("ledger.json") : undefined;
  if (!run.exists(cut.shots)) return [`${cut.shots} does not exist yet`];
  let data;
  try {
    data = run.json(cut.shots);
  } catch (e) {
    return [`${cut.shots} is not valid JSON: ${e.message}`];
  }
  return directionProblems(data, { script: run.json("script.json"), timing: run.json(`${cut.voice}/timing.json`), ledger });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dir, id] = process.argv.slice(2);
  const run = openRun(dir);
  const reasons = checkCut(run, findCut(run, id));
  console.log(reasons.length ? reasons.map((r) => `- ${r}`).join("\n") : "shots ok");
  process.exit(reasons.length ? 1 : 0);
}
