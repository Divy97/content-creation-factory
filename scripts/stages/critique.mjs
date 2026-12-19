import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { motionSheets, sheetFiles } from "../gates/screen-sheets.mjs";
import { critique as validateCritique } from "../run/validate.mjs";
import { commonValues, fillBrief } from "../scene/briefs.mjs";

const MIN_NOTES = 3;
const MIN_CHANGE = 25; // characters. "Make it better" is not a change.

/**
 * The draft video as motion contact sheets, built once and rebuilt when the video changes. They are scratch, not a stage output,
 * so a run that finished before they existed stays finished. Synchronous because a stage builds its tasks synchronously.
 */
function motionFor(run, cut) {
  const video = run.path(`${cut.dir}/video.mp4`);
  if (!existsSync(video)) throw new Error(`${cut.dir}/video.mp4 does not exist, render the draft before the critique`);
  const dir = run.path(`${cut.dir}/motion`);
  const { size, mtimeMs } = statSync(video);
  const source = `${size}-${Math.round(mtimeMs)}`;
  const stamp = join(dir, ".source");
  const map = join(dir, "motion.txt");
  if (existsSync(map) && existsSync(stamp) && readFileSync(stamp, "utf8") === source && sheetFiles(dir).length) return { sheets: sheetFiles(dir), map };
  const build = `${cut.dir}/build.json`;
  const spans = run.exists(build) ? run.json(build).shots.map((s) => ({ id: s.id, start: s.start, end: s.end })) : [];
  const made = motionSheets({ video, dir, spans });
  writeFileSync(stamp, source);
  return { sheets: made.sheets, map: made.map };
}

/**
 * Two isolated critics review the draft cut. One sees pictures with the sound off, the other reads the
 * words and the sound plan. Both get the stills and the motion sheets, so what only shows in motion is seen. Their notes are merged into critique.json.
 */
export default function critique(cut) {
  const eyes = "critique/eyes.json";
  const ears = "critique/ears.json";
  return {
    id: "critique",
    kind: "agent",
    version: 1,
    inputs: () => [`${cut.dir}/sheet.jpg`, `${cut.dir}/frames`, cut.shots, "script.json", `${cut.voice}/timing.json`],
    outputs: () => ["critique.json", eyes, ears],
    tasks: (run) => {
      const motion = motionFor(run, cut);
      const values = {
        ...commonValues(run, cut),
        sheet: run.path(`${cut.dir}/sheet.jpg`),
        frames: run.path(`${cut.dir}/frames`),
        motion: motion.sheets.map((f) => `  - ${f}`).join("\n"),
        times: motion.map,
      };
      return [
        { id: "eyes", tier: "best", out: [eyes], brief: fillBrief("critique-eyes", { ...values, out: run.path(eyes) }) },
        { id: "ears", tier: "strong", out: [ears], brief: fillBrief("critique-ears", { ...values, out: run.path(ears) }) },
      ];
    },
    run(run) {
      const notes = [];
      for (const [by, file] of [["eyes", eyes], ["ears", ears]]) notes.push(...run.json(file).notes.map((n) => ({ ...n, by })));
      run.write("critique.json", { notes });
      run.write("critique.md", `# Critique of the draft\n\n${notes.map((n) => `- ${n.shot} (${n.by}): ${n.problem}\n  Change: ${n.change}`).join("\n")}\n`);
    },
    gate(run) {
      const ids = run.json(cut.shots).shots.map((s) => s.id);
      const reasons = [];
      for (const [by, file] of [["eyes", eyes], ["ears", ears]]) {
        const found = run.json(file);
        reasons.push(...validateCritique(found, { shots: ids }).map((r) => `${by}: ${r}`));
        if ((found.notes ?? []).length < MIN_NOTES) reasons.push(`${by}: write at least ${MIN_NOTES} notes, found ${(found.notes ?? []).length}`);
      }
      for (const n of run.json("critique.json").notes) {
        if ((n.change ?? "").trim().length < MIN_CHANGE) reasons.push(`${n.by} note on ${n.shot}: the change is too vague, name the field and the new value`);
      }
      return reasons;
    },
  };
}
