// `factory.mjs fix <run> <m:ss or seconds> "<instruction>"`. Maps a moment of the finished video to one
// shot and queues a fix of that shot. It changes no picture: the fix stages do, when `next` runs them.
import { copyFileSync, renameSync } from 'node:fs';
import { currentCut } from './cuts.mjs';

/** "6", "6.5", "6s", "0:06", "1:02.5" or "1:02:03" as seconds, or null when it is none of these. */
export function parseTime(text) {
  const t = String(text ?? '').trim();
  let m;
  if ((m = /^(\d+(?:\.\d+)?)s?$/.exec(t))) return Number(m[1]);
  if ((m = /^(\d+):([0-5]?\d(?:\.\d+)?)$/.exec(t))) return Number(m[1]) * 60 + Number(m[2]);
  if ((m = /^(\d+):([0-5]\d):([0-5]\d(?:\.\d+)?)$/.exec(t))) return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  return null;
}

/** Seconds as m:ss, to the nearest second. */
export function mmss(seconds) {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The shot on screen at `at`. A shot owns [start, end), so a cut belongs to the shot that starts there.
 * @param {{ id: string, start: number, end: number }[]} spans
 */
export function shotAt(spans, at) {
  const i = spans.findIndex((s) => at >= s.start && at < s.end);
  if (i < 0) return null;
  const s = spans[i];
  const onCut = i > 0 && at === s.start;
  const where = `${mmss(at)} is inside ${s.id} (${mmss(s.start)} to ${mmss(s.end)})`;
  const why = onCut
    ? `${at}s is exactly where ${s.id} starts and ${spans[i - 1].id} ends. A cut belongs to the shot that starts there, so the fix goes to ${s.id}. To fix ${spans[i - 1].id}, give a time before ${at}s.`
    : `${where}.`;
  return { ...s, why };
}

const fail = (error, more = {}) => ({ error, ...more });

export default async function fix(run, args) {
  const [when, ...words] = args ?? [];
  const instruction = words.join(' ').replace(/\s+/g, ' ').trim();
  if (!when || !instruction) return fail('usage: factory.mjs fix <run> <m:ss or seconds> "<instruction>"');
  const at = parseTime(when);
  if (at === null) return fail(`"${when}" is not a time. Use m:ss such as 0:06, or seconds such as 6.5.`);

  const open = run.state.fixes.find((f) => !run.state.stages[`render:fix-${f.n}`]?.done);
  if (open) {
    return fail(`Fix ${open.n} (shot ${open.shot}, "${open.instruction}") is not finished. Call next to finish it, then fix the next moment.`, { fix: open.n });
  }

  const cut = currentCut(run);
  const built = `${cut.dir}/build.json`;
  if (!run.exists('out/final.mp4') || !run.exists(built) || !run.state.stages[`render:${cut.id}`]?.done) {
    return fail('There is no finished video to fix yet. Call next until it prints done, then fix a moment.');
  }
  const info = run.json(built);
  const hit = shotAt(info.shots, at);
  if (!hit) {
    return fail(`${at} s is past the end. The video is ${info.seconds} s long (${mmss(info.seconds)}). Nothing was changed.`, { seconds: info.seconds });
  }

  const n = run.state.fixes.length + 1;
  // Keep the video the user has now, so the two can be compared. Temporary file then rename.
  const keep = run.path(`out/final.${n}.mp4`);
  copyFileSync(run.path('out/final.mp4'), `${keep}.tmp`);
  renameSync(`${keep}.tmp`, keep);

  const request = { n, at, shot: hit.id, from: hit.start, to: hit.end, instruction };
  run.write(`cuts/fix-${n}/fix.json`, request);
  run.state.fixes.push({ n, at, shot: hit.id, instruction });
  run.save();

  const span = `${hit.id} (${mmss(hit.start)} to ${mmss(hit.end)})`;
  return {
    fix: n,
    shot: hit.id,
    span: [hit.start, hit.end],
    why: hit.why,
    keeps: run.path(`out/final.${n}.mp4`),
    message: `shot ${span} queued for fix ${n}. ${hit.why} The old video is kept as out/final.${n}.mp4. Call next to redo the shot and render.`,
  };
}
