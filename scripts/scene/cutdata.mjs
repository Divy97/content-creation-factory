import { dirname, join, basename } from "node:path";
import { existsSync } from "node:fs";
import { baseLang } from "../run/cuts.mjs";

/** The run-relative paths a build reads. A translated cut keeps the shots and art of the current cut. */
export function cutPaths(run, cut) {
  const home = dirname(cut.shots);
  const own = cut.lang === baseLang(run);
  return {
    shots: cut.shots,
    script: cut.script,
    timing: `${cut.voice}/timing.json`,
    voice: `${cut.voice}/vo.wav`,
    style: "style.json",
    assets: `${home}/assets.json`,
    // The shots name words of the base language. A translated cut maps them by fraction of the line.
    source: own ? null : `cuts/${baseLang(run)}-voice/timing.json`,
    baseScript: "script.json",
  };
}

/** Finds the file an assets.json value points at. */
function assetFile(run, cut, value) {
  const rel = typeof value === "string" ? value : value?.file;
  if (!rel) return null;
  for (const guess of [rel, join(dirname(cut.shots), rel), join("assets", basename(rel))]) {
    try { if (run.exists(guess)) return run.path(guess); } catch { /* a path outside the run folder is skipped */ }
  }
  return null;
}

/** Everything the build needs, read once. `images` maps "<shot>.<part>" to an absolute file. */
export function readCut(run, cut) {
  const p = cutPaths(run, cut);
  const map = run.exists(p.assets) ? run.json(p.assets) : {};
  const images = {};
  const lost = [];
  for (const [key, value] of Object.entries(map)) {
    const file = assetFile(run, cut, value);
    if (file) images[key] = file;
    else lost.push(`${key}: the file ${JSON.stringify(value)} named in ${p.assets} does not exist`);
  }
  return {
    paths: p,
    shots: run.json(p.shots).shots,
    script: run.json(p.script),
    baseScript: run.json(p.baseScript),
    timing: run.json(p.timing),
    source: p.source && run.exists(p.source) ? run.json(p.source) : undefined,
    style: run.json(p.style),
    images,
    lost,
    voice: run.path(p.voice),
  };
}
