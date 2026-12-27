import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { shots as validateShots } from "../run/validate.mjs";
import { runAccount, withAccount } from "../account.mjs";
import { buildInputs, readCut } from "../scene/cutdata.mjs";
import { checkProject } from "../scene/hyperframes.mjs";
import { artProblems, writeProject } from "../scene/project.mjs";
import { CEILING, TARGET } from "../audio/mix.mjs";

// What the project holds, minus dot folders, because render leaves its own state in there.
function treeHash(dir, h = createHash("sha256"), base = dir) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".")) continue;
    const file = join(dir, name);
    if (statSync(file).isDirectory()) treeHash(file, h, base);
    else h.update(file.slice(base.length)).update(readFileSync(file));
  }
  return h;
}

/** The shots minus layers that stay in their plate, named "<shot>.layer.<id>" in `baked`. */
export function withoutBaked(shots, baked) {
  const gone = new Set(baked);
  return shots.map((s) => (s.layers ? { ...s, layers: s.layers.filter((l) => !gone.has(`${s.id}.layer.${l.id}`)) } : s));
}

/** Fills the template from shots.json and assembles one HyperFrames project per cut. */
export default function build(cut) {
  const project = `${cut.dir}/project`;
  return {
    id: `build:${cut.id}`,
    kind: "script",
    version: 1,
    inputs: (run) => buildInputs(run, cut),
    outputs: () => [project, `${cut.dir}/build.json`],
    async run(run, { log }) {
      const data = readCut(run, cut);
      const problems = [...data.lost, ...validateShots({ shots: data.shots }, data.baseScript, data.source ?? data.timing)];
      if (problems.length) throw new Error(`shots.json is not buildable:\n${problems.join("\n")}`);
      const shots = withoutBaked(data.shots, data.baked);
      const made = await writeProject({
        dir: run.path(project),
        shots: withAccount(shots, runAccount(run)),
        timing: data.timing,
        source: data.source,
        style: data.style,
        images: data.images,
        voice: data.voice,
        title: data.script.title,
        lang: cut.lang,
        fontCache: run.path(".cache/fonts"),
        log,
      });
      run.write(`${cut.dir}/build.json`, {
        seconds: made.plan.seconds,
        shots: made.plan.shots.map((s) => ({ id: s.id, start: s.start, end: s.end, technique: s.technique })),
        loudness: made.level,
        hash: treeHash(run.path(project)).digest("hex").slice(0, 16),
        problems: artProblems(shots, made.art),
      });
    },
    async gate(run) {
      const info = run.json(`${cut.dir}/build.json`);
      const reasons = [...info.problems];
      if (!(Math.abs(info.loudness.lufs - TARGET) < 1.5)) reasons.push(`mix is ${info.loudness.lufs} LUFS, expected about ${TARGET}`);
      if (!(info.loudness.peak <= CEILING + 0.05)) reasons.push(`mix peaks at ${info.loudness.peak} dB, over the ${CEILING} dB ceiling`);
      if (reasons.length) return reasons;
      return checkProject(run.path(project));
    },
  };
}
