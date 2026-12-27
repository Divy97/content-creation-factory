import { dirname, join, basename } from "node:path";
import { existsSync } from "node:fs";
import { RUN_ACCOUNT } from "../account.mjs";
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
    // Layers the assets stage baked into their plate: they are not animated.
    baked: `${home}/baked.json`,
    // The shots name words of the base language. A translated cut maps them by fraction of the line.
    source: own ? null : `cuts/${baseLang(run)}-voice/timing.json`,
    baseScript: "script.json",
  };
}

/** Finds the file an assets.json value points at, as a run-relative path. */
function assetFile(run, cut, value) {
  const rel = typeof value === "string" ? value : value?.file;
  if (!rel) return null;
  for (const guess of [rel, join(dirname(cut.shots), rel), join("assets", basename(rel))]) {
    try { if (run.exists(guess)) return guess; } catch { /* a path outside the run folder is skipped */ }
  }
  return null;
}

/**
 * Every file whose content feeds a build. The pictures count too: their names come from the prompt, so one that is
 * made again keeps its name, and assets.json alone would not show the change.
 */
export function buildInputs(run, cut) {
  const p = cutPaths(run, cut);
  const map = run.exists(p.assets) ? run.json(p.assets) : {};
  const pictures = Object.values(map).map((v) => assetFile(run, cut, v)).filter(Boolean);
  return [...Object.values(p).filter(Boolean), ...(run.exists(RUN_ACCOUNT) ? [RUN_ACCOUNT] : []), ...new Set(pictures)];
}

/** Everything the build needs, read once. `images` maps "<shot>.<part>" to an absolute file. */
export function readCut(run, cut) {
  const p = cutPaths(run, cut);
  const map = run.exists(p.assets) ? run.json(p.assets) : {};
  const images = {};
  const lost = [];
  for (const [key, value] of Object.entries(map)) {
    const file = assetFile(run, cut, value);
    if (file) images[key] = run.path(file);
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
    baked: run.exists(p.baked) ? run.json(p.baked) : [],
    voice: run.path(p.voice),
  };
}
